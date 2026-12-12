"use client";

import { use, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import hljs from "highlight.js";
import "highlight.js/styles/github.css";
import { StatusBadge } from "@/components/StatusBadge";
import {
  computeFaceAlerts,
  countCameraRevoked,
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
  telemetryWarnings: number;
}

const EVENT_BADGE_COLORS: Record<string, { bg: string; color: string }> = {
  integrity_blur: { bg: "#fef3c7", color: "#92400e" },
  integrity_focus: { bg: "#e0f2fe", color: "#075985" },
  clipboard_paste: { bg: "#fce7f3", color: "#9d174d" },
  snapshot: { bg: "#ede9fe", color: "#5b21b6" },
  camera_revoked: { bg: "#fee2e2", color: "#991b1b" },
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

  if (loading) {
    return (
      <main className="page-shell">
        <div className="card">
          <p style={{ margin: 0, color: "var(--text-muted)" }}>Loading session...</p>
        </div>
      </main>
    );
  }

  if (error || !detail) {
    return (
      <main className="page-shell">
        <div className="card">
          <p style={{ color: "var(--danger)", marginTop: 0 }}>{error || "Session not found"}</p>
          <Link href="/reviewer/sessions">← Back to Sessions</Link>
        </div>
      </main>
    );
  }

  const { session, events, flags, telemetryWarnings } = detail;
  const faceAlerts = computeFaceAlerts(events);
  const cameraRevokedCount = countCameraRevoked(events);
  const prohibitedObjectCount = countProhibitedObjectFrames(events);
  const hasFaceAlerts =
    faceAlerts.noFaceCount > 0 ||
    faceAlerts.multipleFaceCount > 0 ||
    faceAlerts.faceMismatchCount > 0 ||
    cameraRevokedCount > 0 ||
    prohibitedObjectCount > 0;

  return (
    <main className="page-shell">
      <div className="card">
        <p style={{ marginTop: 0, marginBottom: "1rem", fontSize: "0.9rem" }}>
          <Link href="/reviewer/sessions">← Back to Sessions</Link>
        </p>

      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          borderBottom: "1px solid #e5e7eb",
          paddingBottom: "1rem",
          marginBottom: "1.5rem",
        }}
      >
        <div>
          <h1 style={{ margin: "0 0 0.25rem 0" }}>{session.candidate.name}</h1>
          <p style={{ margin: 0, color: "#4b5563" }}>{session.candidate.email}</p>
        </div>
        <div style={{ textAlign: "right" }}>
          <StatusBadge status={session.status} />
          {session.late && (
            <div style={{ color: "#dc2626", fontSize: "0.85rem", marginTop: "0.25rem" }}>
              Late submission
            </div>
          )}
        </div>
      </header>

      <section
        className="card-subtle"
        style={{
          display: "flex",
          alignItems: "center",
          gap: "1rem",
          marginBottom: "1.25rem",
        }}
      >
        <div>
          <h2 style={{ margin: "0 0 0.25rem", fontSize: "1rem" }}>Candidate Photo</h2>
          <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-subtle)" }}>
            Baseline photo captured during onboarding / camera check.
          </p>
        </div>
        {session.referencePhoto ? (
          <Image
            src={session.referencePhoto}
            alt="Candidate reference photo"
            width={160}
            height={90}
            unoptimized
            style={{
              marginLeft: "auto",
              borderRadius: 8,
              border: "1px solid var(--border-strong)",
              backgroundColor: "#0f172a",
            }}
          />
        ) : (
          <span
            style={{
              marginLeft: "auto",
              fontSize: "0.85rem",
              color: "var(--text-subtle)",
            }}
          >
            No reference photo captured
          </span>
        )}
      </section>

      {telemetryWarnings > 0 && (
        <div
          role="alert"
          style={{
            backgroundColor: "#fef3c7",
            border: "1px solid #f59e0b",
            color: "#92400e",
            padding: "0.75rem 1rem",
            borderRadius: 6,
            marginBottom: "1.5rem",
          }}
        >
          Warning: {telemetryWarnings} malformed telemetry event(s) were skipped.
        </div>
      )}

      <section
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: "0.75rem",
          marginBottom: hasFaceAlerts ? "0.75rem" : "1.5rem",
        }}
      >
        {[
          { label: "Total Flags", value: flags.flagCount },
          { label: "Blur Events", value: flags.blurCount },
          { label: "Large Pastes (>100)", value: flags.largePasteCount },
          { label: "Snapshots", value: flags.snapshotCount },
        ].map((item) => (
          <div
            key={item.label}
            style={{
              border: "1px solid #e5e7eb",
              borderRadius: 6,
              padding: "0.75rem",
              backgroundColor: "#f9fafb",
            }}
          >
            <div style={{ fontSize: "0.8rem", color: "#6b7280" }}>{item.label}</div>
            <div style={{ fontSize: "1.25rem", fontWeight: 700 }}>{item.value}</div>
          </div>
        ))}
      </section>

      {hasFaceAlerts && (
        <section
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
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
                borderRadius: 6,
                padding: "0.75rem",
                backgroundColor: "#fef2f2",
              }}
            >
              <div style={{ fontSize: "0.8rem", color: "#991b1b" }}>{item.label}</div>
              <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "#991b1b" }}>
                {item.value}
              </div>
            </div>
          ))}
        </section>
      )}

      <section style={{ marginBottom: "2rem" }}>
        <h2>Submitted Code</h2>
        <pre
          style={{
            border: "1px solid #e5e7eb",
            borderRadius: 6,
            padding: "1rem",
            backgroundColor: "#f8fafc",
            overflowX: "auto",
          }}
        >
          <code ref={codeRef}>{session.code || "// No code submitted"}</code>
        </pre>
      </section>

      <section>
        <h2>Telemetry Timeline ({events.length})</h2>
        {events.length === 0 ? (
          <p style={{ color: "#6b7280" }}>No telemetry data</p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            {events.map((ev, idx) => {
              const badge = EVENT_BADGE_COLORS[ev.type] ?? {
                bg: "#f3f4f6",
                color: "#374151",
              };
              const snapshotUrl =
                ev.type === "snapshot" && typeof ev.data.dataUrl === "string"
                  ? ev.data.dataUrl
                  : null;

              return (
                <li
                  key={ev.id || idx}
                  style={{
                    border: "1px solid #e5e7eb",
                    borderRadius: 6,
                    padding: "0.75rem 1rem",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "1rem",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
                    <span
                      style={{
                        padding: "0.2rem 0.55rem",
                        borderRadius: 4,
                        fontSize: "0.8rem",
                        fontWeight: 600,
                        backgroundColor: badge.bg,
                        color: badge.color,
                      }}
                    >
                      {ev.type}
                    </span>
                    {ev.type === "clipboard_paste" && (
                      <span style={{ fontSize: "0.9rem", color: "#374151" }}>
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
                            border: "1px solid #d1d5db",
                          }}
                        />
                        {typeof ev.data.source === "string" && (
                          <span style={{ fontSize: "0.75rem", color: "#4b5563" }}>
                            {ev.data.source}
                          </span>
                        )}
                        {ev.data.isDarkFrame === true && (
                          <span
                            style={{
                              fontSize: "0.75rem",
                              fontWeight: 600,
                              padding: "0.1rem 0.45rem",
                              borderRadius: 4,
                              backgroundColor: "#fee2e2",
                              color: "#991b1b",
                            }}
                          >
                            Dark frame
                          </span>
                        )}
                        {typeof ev.data.motionScore === "number" && (
                          <span style={{ fontSize: "0.75rem", color: "#4b5563" }}>
                            Motion: {ev.data.motionScore}%
                          </span>
                        )}
                        {ev.data.faceCount === 0 && (
                          <span
                            style={{
                              fontSize: "0.75rem",
                              fontWeight: 600,
                              padding: "0.1rem 0.45rem",
                              borderRadius: 4,
                              backgroundColor: "#fee2e2",
                              color: "#991b1b",
                            }}
                          >
                            No face
                          </span>
                        )}
                        {typeof ev.data.faceCount === "number" && ev.data.faceCount > 1 && (
                          <span
                            style={{
                              fontSize: "0.75rem",
                              fontWeight: 600,
                              padding: "0.1rem 0.45rem",
                              borderRadius: 4,
                              backgroundColor: "#fee2e2",
                              color: "#991b1b",
                            }}
                          >
                            Multiple faces ({ev.data.faceCount})
                          </span>
                        )}
                        {ev.data.faceMatch === false && (
                          <span
                            style={{
                              fontSize: "0.75rem",
                              fontWeight: 600,
                              padding: "0.1rem 0.45rem",
                              borderRadius: 4,
                              backgroundColor: "#fee2e2",
                              color: "#991b1b",
                            }}
                          >
                            Face mismatch
                            {typeof ev.data.faceDistance === "number"
                              ? ` (${distanceToSimilarityPercent(ev.data.faceDistance)}% similarity)`
                              : ""}
                          </span>
                        )}
                        {ev.data.faceMatch === true && (
                          <span
                            style={{
                              fontSize: "0.75rem",
                              fontWeight: 600,
                              padding: "0.1rem 0.45rem",
                              borderRadius: 4,
                              backgroundColor: "#dcfce7",
                              color: "#166534",
                            }}
                          >
                            Face match
                            {typeof ev.data.faceDistance === "number"
                              ? ` (${distanceToSimilarityPercent(ev.data.faceDistance)}% similarity)`
                              : ""}
                          </span>
                        )}
                        {Array.isArray(ev.data.detectedObjects) &&
                          ev.data.detectedObjects.length > 0 && (
                            <span
                              style={{
                                fontSize: "0.75rem",
                                fontWeight: 600,
                                padding: "0.1rem 0.45rem",
                                borderRadius: 4,
                                backgroundColor: "#fee2e2",
                                color: "#991b1b",
                              }}
                            >
                              Detected: {(ev.data.detectedObjects as string[]).join(", ")}
                            </span>
                          )}
                      </div>
                    )}
                  </div>
                  <span style={{ fontSize: "0.8rem", color: "#6b7280", whiteSpace: "nowrap" }}>
                    {new Date(ev.serverTime).toLocaleTimeString()}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      </div>
    </main>
  );
}
