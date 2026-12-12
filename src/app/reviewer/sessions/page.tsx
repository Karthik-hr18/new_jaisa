"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { StatusBadge } from "@/components/StatusBadge";

interface SessionRow {
  id: string;
  candidate: {
    name: string;
    email: string;
  };
  status: string;
  flagCount: number;
  flagReasons?: string[];
  startedAt: string;
  submittedAt: string | null;
}

type StatusFilter = "all" | "in_progress" | "submitted" | "expired" | "flagged";

export default function ReviewerSessionsPage() {
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch("/api/reviewer/sessions", { cache: "no-store" });
        if (!res.ok) {
          throw new Error("Failed to load sessions");
        }
        const data = (await res.json()) as { sessions: SessionRow[] };
        if (!cancelled) setSessions(data.sessions);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load sessions");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const totalSessions = sessions.length;
  const submittedCount = sessions.filter((s) => s.status === "submitted").length;
  const inProgressCount = sessions.filter((s) => s.status === "in_progress").length;
  const flaggedSessionsCount = sessions.filter((s) => s.flagCount > 0).length;

  const query = searchQuery.trim().toLowerCase();
  const filteredSessions = sessions.filter((s) => {
    const matchesQuery =
      !query ||
      s.candidate.name.toLowerCase().includes(query) ||
      s.candidate.email.toLowerCase().includes(query);
    if (!matchesQuery) return false;
    if (statusFilter === "flagged") return s.flagCount > 0;
    if (statusFilter === "all") return true;
    return s.status === statusFilter;
  });

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#f8fafc" }}>
      {/* Top Navigation Bar */}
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
            AssessPro Reviewer
          </span>
        </div>
        <Link
          href="/"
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
          Candidate View
        </Link>
      </header>

      <main className="page-shell" style={{ maxWidth: 1120 }}>
        <div style={{ marginBottom: "1.5rem" }}>
          <h1 style={{ margin: "0 0 0.25rem", fontSize: "1.65rem", letterSpacing: "-0.02em", color: "#0f172a" }}>
            Candidate Sessions
          </h1>
          <p style={{ margin: 0, color: "#64748b", fontSize: "0.92rem" }}>
            Review submission status, proctoring flags, and full session audit timelines.
          </p>
        </div>

        {/* Summary KPI Strip */}
        <section
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: "0.85rem",
            marginBottom: "1.5rem",
          }}
        >
          {[
            { label: "Total Attempts", value: totalSessions, color: "#0f172a", bg: "#ffffff", border: "#e2e8f0" },
            { label: "Submitted", value: submittedCount, color: "#166534", bg: "#ffffff", border: "#bbf7d0" },
            { label: "In-Progress", value: inProgressCount, color: "#1e40af", bg: "#ffffff", border: "#bfdbfe" },
            { label: "Flagged Sessions", value: flaggedSessionsCount, color: flaggedSessionsCount > 0 ? "#dc2626" : "#0f172a", bg: "#ffffff", border: flaggedSessionsCount > 0 ? "#fecaca" : "#e2e8f0" },
          ].map((kpi) => (
            <div
              key={kpi.label}
              style={{
                backgroundColor: kpi.bg,
                border: `1px solid ${kpi.border}`,
                borderRadius: 10,
                padding: "1rem 1.15rem",
                boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
              }}
            >
              <div style={{ fontSize: "0.78rem", fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                {kpi.label}
              </div>
              <div style={{ fontSize: "1.65rem", fontWeight: 700, color: kpi.color, marginTop: "0.2rem" }}>
                {kpi.value}
              </div>
            </div>
          ))}
        </section>

        {/* Search & Filter Bar */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
            marginBottom: "1rem",
          }}
        >
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by candidate name or email..."
            aria-label="Search candidates"
            className="input-field"
            style={{ maxWidth: 320, padding: "0.55rem 0.85rem", fontSize: "0.88rem" }}
          />
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
            {(
              [
                { id: "all", label: "All" },
                { id: "in_progress", label: "In-Progress" },
                { id: "submitted", label: "Submitted" },
                { id: "expired", label: "Expired" },
                { id: "flagged", label: "Flagged" },
              ] as const
            ).map((opt) => {
              const active = statusFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatusFilter(opt.id)}
                  style={{
                    padding: "0.4rem 0.8rem",
                    fontSize: "0.8rem",
                    fontWeight: 600,
                    borderRadius: 9999,
                    cursor: "pointer",
                    border: active ? "1px solid #2563eb" : "1px solid #cbd5e1",
                    backgroundColor: active ? "#2563eb" : "#ffffff",
                    color: active ? "#ffffff" : "#475569",
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Sessions Table Card */}
        <div
          style={{
            backgroundColor: "#ffffff",
            border: "1px solid #cbd5e1",
            borderRadius: 10,
            overflow: "hidden",
            boxShadow: "0 4px 16px -8px rgba(15, 23, 42, 0.1)",
          }}
        >
          <div style={{ padding: loading || error || filteredSessions.length === 0 ? "2rem" : 0 }}>
            {loading && <p style={{ margin: 0, color: "var(--text-muted)" }}>Loading sessions...</p>}
            {error && <p style={{ margin: 0, color: "var(--danger)" }}>{error}</p>}

            {!loading && !error && filteredSessions.length === 0 && (
              <p style={{ margin: 0, color: "var(--text-subtle)" }}>
                {sessions.length === 0
                  ? "No assessment sessions found."
                  : "No sessions match your search or filter."}
              </p>
            )}

            {!loading && !error && filteredSessions.length > 0 && (
              <div style={{ overflowX: "auto" }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Candidate</th>
                      <th>Email</th>
                      <th>Status</th>
                      <th>Flags</th>
                      <th>Started</th>
                      <th style={{ textAlign: "right" }}>Report</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSessions.map((s) => (
                      <tr key={s.id}>
                        <td style={{ fontWeight: 600, color: "#0f172a" }}>{s.candidate.name}</td>
                        <td style={{ color: "#475569" }}>{s.candidate.email}</td>
                        <td>
                          <StatusBadge status={s.status} />
                        </td>
                        <td>
                          <span
                            title={
                              s.flagReasons && s.flagReasons.length > 0
                                ? `Flagged for: ${s.flagReasons.join(", ")}`
                                : "No flags"
                            }
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              minWidth: 28,
                              padding: "0.15rem 0.55rem",
                              borderRadius: 9999,
                              fontSize: "0.8rem",
                              fontWeight: 700,
                              cursor: s.flagCount > 0 ? "help" : "default",
                              backgroundColor: s.flagCount > 0 ? "#fee2e2" : "#f1f5f9",
                              color: s.flagCount > 0 ? "#991b1b" : "#475569",
                            }}
                          >
                            {s.flagCount}
                          </span>
                        </td>
                        <td style={{ fontSize: "0.84rem", color: "#64748b", whiteSpace: "nowrap" }}>
                          {new Date(s.startedAt).toLocaleString()}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <Link
                            href={`/reviewer/sessions/${s.id}`}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              padding: "0.35rem 0.85rem",
                              borderRadius: 6,
                              backgroundColor: "#eff6ff",
                              border: "1px solid #bfdbfe",
                              color: "#1d4ed8",
                              fontSize: "0.8rem",
                              fontWeight: 600,
                              textDecoration: "none",
                            }}
                          >
                            View
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
