"use client";

import { ClipboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createIntegrityClient, IntegrityClient } from "@/lib/integrity";
import { remainingMs } from "@/lib/timer";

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
  const [submitting, setSubmitting] = useState(false);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState("");

  const codeRef = useRef(code);
  codeRef.current = code;

  const submittedRef = useRef(false);
  const clientRef = useRef<IntegrityClient | null>(null);
  const tokenRef = useRef<string | null>(null);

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
      let token = sessionStorage.getItem("assessment_token");
      let expiresAt = sessionStorage.getItem("assessment_expiresAt");

      if (!token || !expiresAt) {
        const candidateRaw = sessionStorage.getItem("assessment_candidate");
        if (!candidateRaw) {
          router.replace("/");
          return;
        }

        const candidate = JSON.parse(candidateRaw) as { name: string; email: string };
        const res = await fetch("/api/sessions/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(candidate),
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          if (!cancelled) setError(data.error ?? "Failed to start session.");
          return;
        }

        const data = (await res.json()) as { token: string; expiresAt: string };
        token = data.token;
        expiresAt = data.expiresAt;
        sessionStorage.setItem("assessment_token", token);
        sessionStorage.setItem("assessment_expiresAt", expiresAt);
      }

      if (cancelled) return;

      tokenRef.current = token;
      const integrity = createIntegrityClient(token);
      clientRef.current = integrity;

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

  return (
    <main style={{ maxWidth: 800, margin: "2rem auto", padding: "0 1rem" }}>
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderBottom: "1px solid #e5e7eb",
          paddingBottom: "1rem",
          marginBottom: "1.5rem",
        }}
      >
        <h1 style={{ margin: 0, fontSize: "1.5rem" }}>Coding Assessment</h1>
        <div
          data-testid="countdown-timer"
          style={{
            fontSize: "1.25rem",
            fontWeight: 700,
            fontVariantNumeric: "tabular-nums",
            color: timeLeftMs !== null && timeLeftMs < 60_000 ? "#dc2626" : "#111827",
          }}
        >
          {timeLeftMs === null ? "--:--" : formatCountdown(timeLeftMs)}
        </div>
      </header>

      <section
        style={{
          backgroundColor: "#f9fafb",
          border: "1px solid #e5e7eb",
          borderRadius: 6,
          padding: "1rem",
          marginBottom: "1.5rem",
        }}
      >
        <h2 style={{ marginTop: 0, fontSize: "1.1rem" }}>Problem: Two Sum</h2>
        <p style={{ marginBottom: 0, color: "#374151" }}>
          Given an array of integers <code>nums</code> and an integer <code>target</code>,
          return indices of the two numbers such that they add up to <code>target</code>.
        </p>
      </section>

      <textarea
        aria-label="Code editor"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        onPaste={handlePaste}
        disabled={expired || submitting}
        placeholder="// Write your solution here..."
        rows={16}
        style={{
          width: "100%",
          boxSizing: "border-box",
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
          fontSize: "0.95rem",
          padding: "0.75rem",
          border: "1px solid #d1d5db",
          borderRadius: 6,
          marginBottom: "1rem",
        }}
      />

      {error && <p style={{ color: "#dc2626" }}>{error}</p>}

      <button
        type="button"
        disabled={submitting || expired}
        onClick={() => void performSubmit()}
        style={{
          padding: "0.65rem 1.5rem",
          fontSize: "1rem",
          backgroundColor: submitting || expired ? "#9ca3af" : "#16a34a",
          color: "#ffffff",
          border: "none",
          borderRadius: 4,
          cursor: submitting || expired ? "not-allowed" : "pointer",
        }}
      >
        {submitting ? "Submitting..." : "Submit"}
      </button>
    </main>
  );
}
