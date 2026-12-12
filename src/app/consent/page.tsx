"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function ConsentPage() {
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);

  useEffect(() => {
    const raw = sessionStorage.getItem("assessment_candidate");
    if (!raw) {
      router.replace("/");
    }
  }, [router]);

  const handleContinue = () => {
    if (!agreed) return;
    sessionStorage.setItem("assessment_consent", "true");
    router.push("/assessment");
  };

  return (
    <main style={{ maxWidth: 560, margin: "4rem auto", padding: "0 1rem" }}>
      <h1>Assessment Monitoring Consent</h1>
      <p style={{ color: "#374151", lineHeight: 1.6 }}>
        Before starting, please review and acknowledge the proctoring terms for this
        15-minute assessment:
      </p>
      <ul style={{ color: "#374151", lineHeight: 1.7 }}>
        <li>Periodic webcam/screen snapshot frames are captured every 30 seconds.</li>
        <li>Window focus, tab visibility changes, and clipboard paste sizes are recorded.</li>
        <li>Your session automatically submits when the 15:00 timer reaches zero.</li>
      </ul>

      <label
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.5rem",
          margin: "1.5rem 0",
          cursor: "pointer",
        }}
      >
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
        />
        <span>I acknowledge and consent to webcam and screen monitoring during this assessment.</span>
      </label>

      <button
        type="button"
        disabled={!agreed}
        onClick={handleContinue}
        style={{
          padding: "0.65rem 1.25rem",
          fontSize: "1rem",
          backgroundColor: agreed ? "#2563eb" : "#9ca3af",
          color: "#ffffff",
          border: "none",
          borderRadius: 4,
          cursor: agreed ? "pointer" : "not-allowed",
        }}
      >
        Start Assessment
      </button>
    </main>
  );
}
