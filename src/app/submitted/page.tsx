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
    <main style={{ maxWidth: 520, margin: "4rem auto", padding: "0 1rem" }}>
      <h1>Assessment Submitted</h1>
      {result ? (
        <div
          style={{
            backgroundColor: "#f9fafb",
            border: "1px solid #e5e7eb",
            borderRadius: 6,
            padding: "1rem",
            marginTop: "1rem",
          }}
        >
          <p style={{ margin: "0 0 0.5rem 0" }}>
            <strong>Final Status:</strong> {result.status}
          </p>
          <p style={{ margin: 0 }}>
            <strong>Late Submission:</strong> {result.late ? "Yes" : "No"}
          </p>
        </div>
      ) : (
        <p>Your assessment has been recorded.</p>
      )}
      <p style={{ marginTop: "1.5rem" }}>
        <Link href="/">Return to Home</Link>
      </p>
    </main>
  );
}
