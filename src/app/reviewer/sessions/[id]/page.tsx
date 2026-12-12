"use client";

import { use, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import hljs from "highlight.js";
import "highlight.js/styles/github-dark.css";
import { StatusBadge } from "@/components/StatusBadge";
import {
  computeFaceAlerts,
  countCameraRevoked,
  countFullscreenExits,
  countProhibitedObjectFrames,
} from "@/domain/flags";
import { distanceToSimilarityPercent } from "@/lib/faceVerify";

interface SessionDetail {
  session: {
    id: string;
    candidate: { name: string; email: string };
    status: string;
    startedAt: string;
    expiresAt: string;
    submittedAt: string | null;
    code: string;
    late: boolean;
    referencePhoto?: string | null;
  };
  events: Array<{
    id: string;
    type: string;
    clientTime: string;
    serverTime: string;
    data: Record<string, unknown>;
  }>;
  flags: {
    blurCount: number;
    largePasteCount: number;
    snapshotCount: number;
    flagCount: number;
  };
  flagReasons?: string[];
  telemetryWarnings: number;
}

const EVENT_BADGE_COLORS: Record<string, { bg: string; color: string }> = {
  integrity_blur: { bg: "#fef3c7", color: "#92400e" },
  integrity_focus: { bg: "#e0f2fe", color: "#075985" },
  clipboard_paste: { bg: "#fce7f3", color: "#9d174d" },
  snapshot: { bg: "#ede9fe", color: "#5b21b6" },
  camera_revoked: { bg: "#fee2e2", color: "#991b1b" },
  fullscreen_exit: { bg: "#ffedd5", color: "#9a3412" },
};

export default function ReviewerSessionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const codeRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch(`/api/reviewer/sessions/${id}`, { cache: "no-store" });
        if (res.status === 404) {
          throw new Error("Session not found");
        }
        if (!res.ok) {
          throw new Error("Failed to load session detail");
        }
        const data = (await res.json()) as SessionDetail;
        if (!cancelled) setDetail(data);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load session");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (detail && codeRef.current) {
      codeRef.current.removeAttribute("data-highlighted");
      hljs.highlightElement(codeRef.current);
    }
  }, [detail]);

  const headerBar = (
    <header
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0.9rem 2rem",
        backgroundColor: "rgba(255, 255, 255, 0.92)",
        backdropFilter: "blur(8px)",
        color: "#0f172a",
        borderBottom: "1px solid #e2e8f0",
        boxShadow: "0 1px 3px rgba(15, 23, 42, 0.04)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
        <span
          style={{
            width: 30,
            height: 30,
            borderRadius: 8,
            background: "linear-gradient(135deg, #2563eb 0%, #16a34a 100%)",
            color: "#ffffff",
            fontWeight: 800,
            fontSize: "0.82rem",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
          }}
        >
          &lt;/&gt;
        </span>
        <span style={{ fontWeight: 700, fontSize: "1.02rem", letterSpacing: "-0.015em", color: "#0f172a" }}>
          AssessPro Audit Report
        </span>
      </div>
      <Link
        href="/reviewer/sessions"
        style={{
          color: "#1d4ed8",
          backgroundColor: "#eff6ff",
          fontSize: "0.84rem",
          fontWeight: 600,
          padding: "0.42rem 0.9rem",
          borderRadius: 8,
          border: "1px solid #bfdbfe",
          textDecoration: "none",
        }}
      >
        ← All Sessions
      </Link>
    </header>
  );

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", backgroundColor: "#f8fafc" }}>
        {headerBar}
        <main className="page-shell" style={{ maxWidth: 1120 }}>
          <div className="card">
            <p style={{ margin: 0, color: "var(--text-muted)" }}>Loading session report...</p>
          </div>
        </main>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div style={{ minHeight: "100vh", backgroundColor: "#f8fafc" }}>
        {headerBar}
        <main className="page-shell" style={{ maxWidth: 1120 }}>
          <div className="card">
            <p style={{ color: "var(--danger)", marginTop: 0 }}>{error || "Session not found"}</p>
            <Link href="/reviewer/sessions">← Back to Sessions</Link>
          </div>
        </main>
      </div>
    );
  }

  const { session, events, flags, flagReasons = [], telemetryWarnings } = detail;
  const faceAlerts = computeFaceAlerts(events);
  const cameraRevokedCount = countCameraRevoked(events);
  const fullscreenExitCount = countFullscreenExits(events);
  const prohibitedObjectCount = countProhibitedObjectFrames(events);
  const hasAlerts =
    faceAlerts.noFaceCount > 0 ||
    faceAlerts.multipleFaceCount > 0 ||
    faceAlerts.faceMismatchCount > 0 ||
    cameraRevokedCount > 0 ||
    prohibitedObjectCount > 0;

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#f8fafc" }}>
      {headerBar}

      <main className="page-shell" style={{ maxWidth: 1120 }}>
        {/* Candidate Summary Header Card */}
        <section
          style={{
            backgroundColor: "#ffffff",
            border: "1px solid #cbd5e1",
            borderRadius: 10,
            padding: "1.35rem 1.5rem",
            marginBottom: "1.25rem",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "1.25rem",
            boxShadow: "0 2px 10px -6px rgba(15, 23, 42, 0.12)",
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
              <h1 style={{ margin: 0, fontSize: "1.5rem", letterSpacing: "-0.02em", color: "#0f172a" }}>
                {session.candidate.name}
              </h1>
              <StatusBadge status={session.status} />
              {session.late && (
                <span
                  style={{
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    padding: "0.2rem 0.55rem",
                    borderRadius: 9999,
                    backgroundColor: "#fee2e2",
                    color: "#991b1b",
                  }}
                >
                  Late submission
                </span>
              )}
            </div>
            <p style={{ margin: "0.3rem 0 0", color: "#475569", fontSize: "0.92rem" }}>
              {session.candidate.email}
            </p>
            <p style={{ margin: "0.45rem 0 0", color: "#64748b", fontSize: "0.8rem" }}>
              Started: {new Date(session.startedAt).toLocaleString()}
              {session.submittedAt
                ? ` · Submitted: ${new Date(session.submittedAt).toLocaleString()}`
                : ""}
            </p>
          </div>

          {/* Dedicated Candidate Reference Photo Slot */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "0.3rem",
              padding: "0.6rem 0.75rem",
              borderRadius: 8,
              border: "1px solid #e2e8f0",
              backgroundColor: "#f8fafc",
            }}
          >
            <span style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Candidate Photo
            </span>
            {session.referencePhoto ? (
              <Image
                src={session.referencePhoto}
                alt="Candidate reference photo"
                width={144}
                height={81}
                unoptimized
                style={{
                  borderRadius: 6,
                  border: "1px solid #cbd5e1",
                  backgroundColor: "#0f172a",
                }}
              />
            ) : (
              <div
                style={{
                  width: 144,
                  height: 81,
                  borderRadius: 6,
                  border: "1px dashed #cbd5e1",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "0.72rem",
                  color: "#64748b",
                  textAlign: "center",
                  padding: "0.4rem",
                }}
              >
                No photo captured
              </div>
            )}
          </div>
        </section>

        {telemetryWarnings > 0 && (
          <div
            role="alert"
            style={{
              backgroundColor: "#fef3c7",
              border: "1px solid #f59e0b",
              color: "#92400e",
              padding: "0.75rem 1rem",
              borderRadius: 8,
              marginBottom: "1.25rem",
              fontSize: "0.9rem",
              fontWeight: 500,
            }}
          >
            Warning: {telemetryWarnings} malformed telemetry event(s) were skipped.
          </div>
        )}

        {/* Integrity Metrics Grid */}
        {flagReasons.length > 0 && (
          <div
            style={{
              backgroundColor: "#fef2f2",
              border: "1px solid #fecaca",
              color: "#991b1b",
              padding: "0.6rem 1rem",
              borderRadius: 8,
              marginBottom: "0.75rem",
              fontSize: "0.86rem",
            }}
          >
            <strong>Flagged for:</strong> {flagReasons.join(" · ")}
          </div>
        )}
        <section
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: "0.75rem",
            marginBottom: hasAlerts ? "0.75rem" : "1.5rem",
          }}
        >
          {[
            { label: "Total Flags", value: flags.flagCount, alert: flags.flagCount > 0 },
            { label: "Blur Events", value: flags.blurCount, alert: flags.blurCount > 3 },
            { label: "Fullscreen Exits", value: fullscreenExitCount, alert: fullscreenExitCount > 3 },
            { label: "Large Pastes (>100)", value: flags.largePasteCount, alert: flags.largePasteCount > 0 },
            { label: "Snapshots", value: flags.snapshotCount, alert: false },
          ].map((item) => (
            <div
              key={item.label}
              style={{
                border: `1px solid ${item.alert ? "#fecaca" : "#e2e8f0"}`,
                borderRadius: 8,
                padding: "0.85rem 1rem",
                backgroundColor: item.alert ? "#fef2f2" : "#ffffff",
              }}
            >
              <div style={{ fontSize: "0.75rem", fontWeight: 600, color: item.alert ? "#991b1b" : "#64748b", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                {item.label}
              </div>
              <div style={{ fontSize: "1.45rem", fontWeight: 700, color: item.alert ? "#991b1b" : "#0f172a", marginTop: "0.15rem" }}>
                {item.value}
              </div>
            </div>
          ))}
        </section>

        {hasAlerts && (
          <section
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
              gap: "0.75rem",
              marginBottom: "1.5rem",
            }}
          >
            {[
              { label: "Camera Lost", value: cameraRevokedCount },
              { label: "No Face Frames", value: faceAlerts.noFaceCount },
              { label: "Multiple Faces", value: faceAlerts.multipleFaceCount },
              { label: "Face Mismatches", value: faceAlerts.faceMismatchCount },
              { label: "Prohibited Objects", value: prohibitedObjectCount },
            ].map((item) => (
              <div
                key={item.label}
                style={{
                  border: "1px solid #fecaca",
                  borderRadius: 8,
                  padding: "0.75rem 1rem",
                  backgroundColor: "#fef2f2",
                }}
              >
                <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "#991b1b", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                  {item.label}
                </div>
                <div style={{ fontSize: "1.35rem", fontWeight: 700, color: "#991b1b", marginTop: "0.15rem" }}>
                  {item.value}
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Submitted Code Card */}
        <section
          style={{
            border: "1px solid #334155",
            borderRadius: 10,
            overflow: "hidden",
            marginBottom: "1.5rem",
            backgroundColor: "#0d1117",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "0.65rem 1rem",
              backgroundColor: "#161b22",
              borderBottom: "1px solid #30363d",
              color: "#e6edf3",
              fontSize: "0.85rem",
              fontWeight: 600,
            }}
          >
            <span>Submitted Code</span>
            <span style={{ fontSize: "0.75rem", color: "#8b949e", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
              Two Sum
            </span>
          </div>
          <pre
            style={{
              margin: 0,
              padding: "1.1rem 1.25rem",
              overflowX: "auto",
              fontSize: "0.88rem",
              lineHeight: 1.6,
            }}
          >
            <code ref={codeRef}>{session.code || "// No code submitted"}</code>
          </pre>
        </section>

        {/* Telemetry Timeline Card */}
        <section
          style={{
            backgroundColor: "#ffffff",
            border: "1px solid #cbd5e1",
            borderRadius: 10,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              padding: "0.85rem 1.25rem",
              borderBottom: "1px solid #e2e8f0",
              backgroundColor: "#f8fafc",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <h2 style={{ margin: 0, fontSize: "1rem", color: "#0f172a" }}>
              Telemetry Timeline
            </h2>
            <span style={{ fontSize: "0.8rem", fontWeight: 600, color: "#64748b" }}>
              {events.length} event{events.length === 1 ? "" : "s"}
            </span>
          </div>

          <div style={{ padding: "1rem 1.25rem" }}>
            {events.length === 0 ? (
              <p style={{ margin: 0, color: "#64748b" }}>No telemetry data</p>
            ) : (
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "0.7rem" }}>
                {events.map((ev, idx) => {
                  const badge = EVENT_BADGE_COLORS[ev.type] ?? {
                    bg: "#f3f4f6",
                    color: "#374151",
                  };
                  const snapshotUrl =
                    ev.type === "snapshot" && typeof ev.data.dataUrl === "string"
                      ? ev.data.dataUrl
                      : null;

                  const isSuspicious = ev.type === "snapshot" && ev.data.suspicious === true;

                  return (
                    <li
                      key={ev.id || idx}
                      style={{
                        border: `1px solid ${isSuspicious ? "#fca5a5" : "#e2e8f0"}`,
                        borderRadius: 8,
                        padding: "0.75rem 1rem",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "1rem",
                        backgroundColor: isSuspicious ? "#fef2f2" : "#ffffff",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
                        <span
                          style={{
                            padding: "0.2rem 0.55rem",
                            borderRadius: 4,
                            fontSize: "0.78rem",
                            fontWeight: 600,
                            backgroundColor: badge.bg,
                            color: badge.color,
                          }}
                        >
                          {ev.type}
                        </span>
                        {ev.type === "clipboard_paste" && (
                          <span style={{ fontSize: "0.88rem", color: "#334155", fontWeight: 500 }}>
                            {String(ev.data.charCount ?? 0)} chars
                          </span>
                        )}
                        {snapshotUrl && (
                          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                            <Image
                              src={snapshotUrl}
                              alt="Snapshot preview"
                              width={85}
                              height={48}
                              unoptimized
                              style={{
                                height: 48,
                                width: "auto",
                                borderRadius: 4,
                                border: "1px solid #cbd5e1",
                              }}
                            />
                            {isSuspicious && (
                              <span style={{ fontSize: "0.75rem", fontWeight: 700, padding: "0.12rem 0.5rem", borderRadius: 4, backgroundColor: "#dc2626", color: "#ffffff" }}>
                                Suspicious activity
                              </span>
                            )}
                            {typeof ev.data.source === "string" && (
                              <span style={{ fontSize: "0.75rem", color: "#475569" }}>
                                {ev.data.source}
                                {typeof ev.data.trigger === "string" ? ` · ${ev.data.trigger}` : ""}
                              </span>
                            )}
                            {ev.data.isDarkFrame === true && (
                              <span style={{ fontSize: "0.75rem", fontWeight: 600, padding: "0.1rem 0.45rem", borderRadius: 4, backgroundColor: "#fee2e2", color: "#991b1b" }}>
                                Dark frame
                              </span>
                            )}
                            {typeof ev.data.motionScore === "number" && (
                              <span style={{ fontSize: "0.75rem", color: "#475569" }}>
                                Motion: {ev.data.motionScore}%
                              </span>
                            )}
                            {ev.data.faceCount === 0 && (
                              <span style={{ fontSize: "0.75rem", fontWeight: 600, padding: "0.1rem 0.45rem", borderRadius: 4, backgroundColor: "#fee2e2", color: "#991b1b" }}>
                                No face
                              </span>
                            )}
                            {typeof ev.data.faceCount === "number" && ev.data.faceCount > 1 && (
                              <span style={{ fontSize: "0.75rem", fontWeight: 600, padding: "0.1rem 0.45rem", borderRadius: 4, backgroundColor: "#fee2e2", color: "#991b1b" }}>
                                Multiple faces ({ev.data.faceCount})
                              </span>
                            )}
                            {ev.data.faceMatch === false && (
                              <span style={{ fontSize: "0.75rem", fontWeight: 600, padding: "0.1rem 0.45rem", borderRadius: 4, backgroundColor: "#fee2e2", color: "#991b1b" }}>
                                Face mismatch
                                {typeof ev.data.faceDistance === "number"
                                  ? ` (${distanceToSimilarityPercent(ev.data.faceDistance)}% similarity)`
                                  : ""}
                              </span>
                            )}
                            {ev.data.faceMatch === true && (
                              <span style={{ fontSize: "0.75rem", fontWeight: 600, padding: "0.1rem 0.45rem", borderRadius: 4, backgroundColor: "#dcfce7", color: "#166534" }}>
                                Face match
                                {typeof ev.data.faceDistance === "number"
                                  ? ` (${distanceToSimilarityPercent(ev.data.faceDistance)}% similarity)`
                                  : ""}
                              </span>
                            )}
                            {Array.isArray(ev.data.detectedObjects) &&
                              ev.data.detectedObjects.length > 0 && (
                                <span style={{ fontSize: "0.75rem", fontWeight: 600, padding: "0.1rem 0.45rem", borderRadius: 4, backgroundColor: "#fee2e2", color: "#991b1b" }}>
                                  Detected: {(ev.data.detectedObjects as string[]).join(", ")}
                                </span>
                              )}
                          </div>
                        )}
                      </div>
                      <span style={{ fontSize: "0.8rem", color: "#64748b", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                        {new Date(ev.serverTime).toLocaleTimeString()}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
