"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface SubmissionResult {
  status: string;
  late: boolean;
}

export default function SubmittedPage() {
  const [result, setResult] = useState<SubmissionResult | null>(null);

  useEffect(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    const raw = sessionStorage.getItem("assessment_result");
    if (raw) {
      try {
        setResult(JSON.parse(raw) as SubmissionResult);
      } catch {
        setResult(null);
      }
    }
  }, []);

  return (
    <main className="page-shell-narrow">
      <div className="card" style={{ textAlign: "center" }}>
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: "50%",
            backgroundColor: "#dcfce7",
            color: "#16a34a",
            fontSize: "1.6rem",
            fontWeight: 700,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: "1rem",
          }}
        >
          ✓
        </div>
        <h1 style={{ margin: "0 0 0.5rem", fontSize: "1.65rem" }}>Assessment Submitted</h1>
        {result ? (
          <div className="card-subtle" style={{ marginTop: "1.25rem", textAlign: "left" }}>
            <p style={{ margin: "0 0 0.5rem" }}>
              <strong>Final Status:</strong> {result.status}
            </p>
            <p style={{ margin: 0 }}>
              <strong>Late Submission:</strong> {result.late ? "Yes" : "No"}
            </p>
          </div>
        ) : (
          <p style={{ color: "var(--text-muted)" }}>Your assessment has been recorded.</p>
        )}
        <p style={{ marginTop: "1.5rem", marginBottom: 0 }}>
          <Link href="/" className="btn btn-primary" style={{ textDecoration: "none" }}>
            Return to Home
          </Link>
        </p>
      </div>
    </main>
  );
}
