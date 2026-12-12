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
    <main style={{ maxWidth: 960, margin: "3rem auto", padding: "0 1rem" }}>
      <h1 style={{ marginBottom: "1.5rem" }}>Reviewer Dashboard — Sessions</h1>

      {loading && <p>Loading sessions...</p>}
      {error && <p style={{ color: "#dc2626" }}>{error}</p>}

      {!loading && !error && sessions.length === 0 && (
        <p style={{ color: "#6b7280" }}>No assessment sessions found.</p>
      )}

      {!loading && !error && sessions.length > 0 && (
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            border: "1px solid #e5e7eb",
          }}
        >
          <thead>
            <tr style={{ backgroundColor: "#f9fafb", textAlign: "left" }}>
              <th style={{ padding: "0.75rem", borderBottom: "1px solid #e5e7eb" }}>Candidate</th>
              <th style={{ padding: "0.75rem", borderBottom: "1px solid #e5e7eb" }}>Email</th>
              <th style={{ padding: "0.75rem", borderBottom: "1px solid #e5e7eb" }}>Status</th>
              <th style={{ padding: "0.75rem", borderBottom: "1px solid #e5e7eb" }}>Flags</th>
              <th style={{ padding: "0.75rem", borderBottom: "1px solid #e5e7eb" }}>Started</th>
              <th style={{ padding: "0.75rem", borderBottom: "1px solid #e5e7eb" }}>Detail</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => (
              <tr key={s.id} style={{ borderBottom: "1px solid #e5e7eb" }}>
                <td style={{ padding: "0.75rem" }}>{s.candidate.name}</td>
                <td style={{ padding: "0.75rem", color: "#4b5563" }}>{s.candidate.email}</td>
                <td style={{ padding: "0.75rem" }}>
                  <StatusBadge status={s.status} />
                </td>
                <td style={{ padding: "0.75rem", fontWeight: s.flagCount > 0 ? 700 : 400, color: s.flagCount > 0 ? "#dc2626" : "#111827" }}>
                  {s.flagCount}
                </td>
                <td style={{ padding: "0.75rem", fontSize: "0.875rem", color: "#4b5563" }}>
                  {new Date(s.startedAt).toLocaleString()}
                </td>
                <td style={{ padding: "0.75rem" }}>
                  <Link href={`/reviewer/sessions/${s.id}`} style={{ color: "#2563eb" }}>
                    View
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
