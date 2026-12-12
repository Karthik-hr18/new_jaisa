"use client";

import { ClipboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CameraStatus, createIntegrityClient, IntegrityClient } from "@/lib/integrity";
import { loadStoredReferencePhoto } from "@/lib/faceVerify";
import { remainingMs } from "@/domain/timer";

function formatCountdown(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export default function AssessmentPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [timeLeftMs, setTimeLeftMs] = useState<number | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>("initializing");
  const [isFullscreen, setIsFullscreen] = useState(true);
  const [editorTheme, setEditorTheme] = useState<"day" | "night">("night");
  const [submitting, setSubmitting] = useState(false);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState("");

  const codeRef = useRef(code);
  codeRef.current = code;

  const submittedRef = useRef(false);
  const startInFlightRef = useRef<Promise<{ token: string; expiresAt: string } | null> | null>(null);
  const clientRef = useRef<IntegrityClient | null>(null);
  const tokenRef = useRef<string | null>(null);

  useEffect(() => {
    const savedTheme = localStorage.getItem("assessment_editor_theme");
    if (savedTheme === "day" || savedTheme === "night") {
      setEditorTheme(savedTheme);
    }

    const syncFullscreen = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    syncFullscreen();
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
    };
  }, []);

  const toggleEditorTheme = () => {
    setEditorTheme((prev) => {
      const next = prev === "night" ? "day" : "night";
      localStorage.setItem("assessment_editor_theme", next);
      return next;
    });
  };

  const performSubmit = useCallback(async () => {
    if (submittedRef.current || !tokenRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);

    try {
      await clientRef.current?.flush(false);
      clientRef.current?.stop();

      const res = await fetch("/api/sessions/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${tokenRef.current}`,
        },
        body: JSON.stringify({ code: codeRef.current }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to submit assessment.");
        submittedRef.current = false;
        setSubmitting(false);
        return;
      }

      clientRef.current?.clearQueue();
      sessionStorage.setItem(
        "assessment_result",
        JSON.stringify({ status: data.status, late: data.late })
      );
      sessionStorage.removeItem("assessment_token");
      sessionStorage.removeItem("assessment_expiresAt");
      sessionStorage.removeItem("assessment_face_photo");
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
      router.push("/submitted");
    } catch {
      setError("Network error while submitting. Please try again.");
      submittedRef.current = false;
      setSubmitting(false);
    }
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    let countdownId: number | undefined;

    async function init() {
      const candidateRaw = sessionStorage.getItem("assessment_candidate");
      if (!candidateRaw) {
        router.replace("/");
        return;
      }

      if (sessionStorage.getItem("assessment_consent") !== "true") {
        router.replace("/consent");
        return;
      }

      let token = sessionStorage.getItem("assessment_token");
      let expiresAt = sessionStorage.getItem("assessment_expiresAt");

      if (!token || !expiresAt) {
        const candidate = JSON.parse(candidateRaw) as { name: string; email: string };
        const referencePhoto = loadStoredReferencePhoto();
        if (!startInFlightRef.current) {
          startInFlightRef.current = fetch("/api/sessions/start", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...candidate,
              ...(referencePhoto ? { referencePhoto } : {}),
            }),
          }).then(async (res) => {
            if (!res.ok) {
              const data = await res.json().catch(() => ({}));
              throw new Error(data.error ?? "Failed to start session.");
            }
            return (await res.json()) as { token: string; expiresAt: string };
          });
        }

        let data: { token: string; expiresAt: string } | null = null;
        try {
          data = await startInFlightRef.current;
        } catch (err) {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : "Failed to start session.");
          }
          return;
        }

        if (!data) return;
        token = data.token;
        expiresAt = data.expiresAt;
        sessionStorage.setItem("assessment_token", token);
        sessionStorage.setItem("assessment_expiresAt", expiresAt);
      }

      if (cancelled) return;

      tokenRef.current = token;
      const integrity = createIntegrityClient(token, {
        onCameraStatus: setCameraStatus,
      });
      clientRef.current = integrity;
      setSessionReady(true);

      const tick = () => {
        const rem = remainingMs(expiresAt!);
        setTimeLeftMs(rem);
        if (rem <= 0) {
          setExpired(true);
          if (countdownId !== undefined) window.clearInterval(countdownId);
          void performSubmit();
        }
      };

      tick();
      countdownId = window.setInterval(tick, 500);
    }

    void init();

    return () => {
      cancelled = true;
      if (countdownId !== undefined) window.clearInterval(countdownId);
      clientRef.current?.stop();
    };
  }, [performSubmit, router]);

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData?.getData("text") ?? "";
    clientRef.current?.recordPaste(pasted);
  };

  const isNight = editorTheme === "night";
  const cameraBlocked = cameraStatus === "revoked" || cameraStatus === "denied";
  const fullscreenBlocked = sessionReady && !expired && !submitting && !isFullscreen;

  const enterFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
      setIsFullscreen(true);
    } catch {
      // Browser may block programmatic fullscreen without gesture
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked by browser policy
    }
  };

  return (
    <main className="page-shell" style={{ maxWidth: 900 }}>
      {fullscreenBlocked && !cameraBlocked && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Fullscreen mode required"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 49,
            backgroundColor: "rgba(15, 23, 42, 0.82)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
        >
          <div className="card" style={{ maxWidth: 440, textAlign: "center" }}>
            <h2 style={{ margin: "0 0 0.5rem", color: "#b45309" }}>
              Fullscreen Mode Required
            </h2>
            <p style={{ margin: "0 0 1.25rem", color: "var(--text-muted)", lineHeight: 1.55 }}>
              You exited fullscreen mode. The server timer is still running. Please
              re-enter fullscreen mode to continue your assessment.
            </p>
            <button
              type="button"
              onClick={() => void enterFullscreen()}
              className="btn btn-primary"
              style={{ width: "100%" }}
            >
              Enter Fullscreen Mode
            </button>
          </div>
        </div>
      )}
      {cameraBlocked && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Camera access required"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 50,
            backgroundColor: "rgba(15, 23, 42, 0.78)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
        >
          <div className="card" style={{ maxWidth: 440, textAlign: "center" }}>
            <h2 style={{ margin: "0 0 0.5rem", color: "var(--danger)" }}>
              Camera Access Lost
            </h2>
            <p style={{ margin: "0 0 1.25rem", color: "var(--text-muted)", lineHeight: 1.55 }}>
              Camera access is required during this assessment. The server timer is still
              running. Please re-enable your camera in browser settings and click below to
              continue.
            </p>
            <button
              type="button"
              onClick={() => void clientRef.current?.retryCamera()}
              className="btn btn-primary"
              style={{ width: "100%" }}
            >
              Re-enable Camera
            </button>
          </div>
        </div>
      )}
      <div className="card">
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "0.75rem",
            borderBottom: "1px solid var(--border)",
            paddingBottom: "1rem",
            marginBottom: "1.5rem",
          }}
        >
          <h1 style={{ margin: 0, fontSize: "1.5rem", letterSpacing: "-0.02em" }}>
            Coding Assessment
          </h1>
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <span
              style={{
                fontSize: "0.8rem",
                fontWeight: 600,
                padding: "0.25rem 0.65rem",
                borderRadius: 9999,
                backgroundColor:
                  cameraStatus === "live"
                    ? "#dcfce7"
                    : cameraBlocked
                      ? "#fee2e2"
                      : "#fef3c7",
                color:
                  cameraStatus === "live"
                    ? "#166534"
                    : cameraBlocked
                      ? "#991b1b"
                      : "#92400e",
              }}
            >
              Camera:{" "}
              {cameraStatus === "live"
                ? "Live"
                : cameraStatus === "revoked"
                  ? "Lost"
                  : cameraStatus === "denied"
                    ? "Denied"
                    : "Checking..."}
            </span>
            <div
              data-testid="countdown-timer"
              style={{
                fontSize: "1.15rem",
                fontWeight: 700,
                fontVariantNumeric: "tabular-nums",
                padding: "0.25rem 0.7rem",
                borderRadius: 8,
                backgroundColor:
                  timeLeftMs !== null && timeLeftMs < 60_000 ? "#fef2f2" : "#f1f5f9",
                color:
                  timeLeftMs !== null && timeLeftMs < 60_000 ? "#dc2626" : "#0f172a",
              }}
            >
              {timeLeftMs === null ? "--:--" : formatCountdown(timeLeftMs)}
            </div>
          </div>
        </header>

        <section className="card-subtle" style={{ marginBottom: "1.25rem" }}>
          <h2 style={{ margin: "0 0 0.35rem", fontSize: "1.05rem" }}>Problem: Two Sum</h2>
          <p style={{ margin: 0, color: "var(--text-muted)", lineHeight: 1.55 }}>
            Given an array of integers <code>nums</code> and an integer <code>target</code>,
            return indices of the two numbers such that they add up to <code>target</code>.
          </p>
        </section>

        <div
          style={{
            borderRadius: 10,
            overflow: "hidden",
            border: isNight ? "1px solid #334155" : "1px solid var(--border-strong)",
            backgroundColor: isNight ? "#0f172a" : "#ffffff",
            marginBottom: "1.15rem",
            transition: "background-color 0.2s ease, border-color 0.2s ease",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "0.55rem 0.85rem",
              backgroundColor: isNight ? "#1e293b" : "#f8fafc",
              borderBottom: isNight ? "1px solid #334155" : "1px solid var(--border)",
            }}
          >
            <span
              style={{
                fontSize: "0.8rem",
                fontWeight: 600,
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                color: isNight ? "#cbd5e1" : "#475569",
              }}
            >
              solution.js
            </span>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label="Toggle fullscreen"
                style={{
                  padding: "0.3rem 0.65rem",
                  fontSize: "0.78rem",
                  fontWeight: 600,
                  borderRadius: 6,
                  cursor: "pointer",
                  border: isNight ? "1px solid #475569" : "1px solid #cbd5e1",
                  backgroundColor: isNight ? "#0f172a" : "#ffffff",
                  color: isNight ? "#e2e8f0" : "#0f172a",
                }}
              >
                Fullscreen
              </button>
              <button
                type="button"
                onClick={toggleEditorTheme}
                aria-label="Toggle editor theme"
                style={{
                  padding: "0.3rem 0.65rem",
                  fontSize: "0.78rem",
                  fontWeight: 600,
                  borderRadius: 6,
                  cursor: "pointer",
                  border: isNight ? "1px solid #475569" : "1px solid #cbd5e1",
                  backgroundColor: isNight ? "#0f172a" : "#ffffff",
                  color: isNight ? "#e2e8f0" : "#0f172a",
                }}
              >
                {isNight ? "Day Mode" : "Night Mode"}
              </button>
            </div>
          </div>
          <textarea
            aria-label="Code editor"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onPaste={handlePaste}
            disabled={!sessionReady || expired || submitting || cameraBlocked || fullscreenBlocked}
            placeholder="// Write your solution here..."
            rows={16}
            style={{
              display: "block",
              width: "100%",
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
              fontSize: "0.95rem",
              lineHeight: 1.6,
              padding: "0.95rem 1rem",
              border: "none",
              outline: "none",
              resize: "vertical",
              backgroundColor: isNight ? "#0f172a" : "#ffffff",
              color: isNight ? "#e2e8f0" : "#0f172a",
              caretColor: isNight ? "#60a5fa" : "#2563eb",
              opacity: !sessionReady || expired || submitting ? 0.7 : 1,
            }}
          />
        </div>

        {error && (
          <p role="alert" className="field-error" style={{ marginBottom: "0.85rem" }}>
            {error}
          </p>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button
            type="button"
            disabled={!sessionReady || submitting || expired}
            onClick={() => void performSubmit()}
            className="btn btn-success"
            style={{ minWidth: 140 }}
          >
            {submitting ? "Submitting..." : "Submit"}
          </button>
        </div>
      </div>
    </main>
  );
}
