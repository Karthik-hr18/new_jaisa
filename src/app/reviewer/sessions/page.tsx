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
  startedAt: string;
  submittedAt: string | null;
}

export default function ReviewerSessionsPage() {
  const [sessions, setSessions] = useState<SessionRow[]>([]);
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

  return (
    <main className="page-shell">
      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "1.5rem 1.75rem", borderBottom: "1px solid var(--border)" }}>
          <h1 style={{ margin: 0, fontSize: "1.5rem", letterSpacing: "-0.02em" }}>
            Reviewer Dashboard — Sessions
          </h1>
        </div>

        <div style={{ padding: loading || error || sessions.length === 0 ? "1.75rem" : 0 }}>
          {loading && <p style={{ margin: 0, color: "var(--text-muted)" }}>Loading sessions...</p>}
          {error && <p style={{ margin: 0, color: "var(--danger)" }}>{error}</p>}

          {!loading && !error && sessions.length === 0 && (
            <p style={{ margin: 0, color: "var(--text-subtle)" }}>No assessment sessions found.</p>
          )}

          {!loading && !error && sessions.length > 0 && (
            <div style={{ overflowX: "auto" }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Candidate</th>
                    <th>Email</th>
                    <th>Status</th>
                    <th>Flags</th>
                    <th>Started</th>
                    <th>Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((s) => (
                    <tr key={s.id}>
                      <td style={{ fontWeight: 600 }}>{s.candidate.name}</td>
                      <td style={{ color: "var(--text-muted)" }}>{s.candidate.email}</td>
                      <td>
                        <StatusBadge status={s.status} />
                      </td>
                      <td
                        style={{
                          fontWeight: s.flagCount > 0 ? 700 : 500,
                          color: s.flagCount > 0 ? "var(--danger)" : "var(--text)",
                        }}
                      >
                        {s.flagCount}
                      </td>
                      <td style={{ fontSize: "0.85rem", color: "var(--text-subtle)" }}>
                        {new Date(s.startedAt).toLocaleString()}
                      </td>
                      <td>
                        <Link href={`/reviewer/sessions/${s.id}`} style={{ fontWeight: 600 }}>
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
  );
}
