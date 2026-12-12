"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export default function HomePage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");

  const isFilled = name.trim().length > 0 && email.trim().length > 0;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!isFilled) return;

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Please enter a valid email address.");
      return;
    }

    sessionStorage.setItem(
      "assessment_candidate",
      JSON.stringify({ name: name.trim(), email: email.trim() })
    );
    router.push("/consent");
  };

  return (
    <main style={{ maxWidth: 480, margin: "4rem auto", padding: "0 1rem" }}>
      <h1>Proctored Coding Assessment</h1>
      <p style={{ color: "#4b5563" }}>
        Enter your name and email to begin the 15-minute coding assessment.
      </p>

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1rem", marginTop: "1.5rem" }}>
        <label style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
          <span>Full Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError("");
            }}
            placeholder="Jane Doe"
            required
            style={{ padding: "0.5rem", fontSize: "1rem", border: "1px solid #d1d5db", borderRadius: 4 }}
          />
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
          <span>Email</span>
          <input
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setError("");
            }}
            placeholder="jane@example.com"
            required
            style={{ padding: "0.5rem", fontSize: "1rem", border: "1px solid #d1d5db", borderRadius: 4 }}
          />
        </label>

        {error && <p style={{ color: "#dc2626", margin: 0 }}>{error}</p>}

        <button
          type="submit"
          disabled={!isFilled}
          style={{
            padding: "0.65rem 1rem",
            fontSize: "1rem",
            backgroundColor: isFilled ? "#2563eb" : "#9ca3af",
            color: "#ffffff",
            border: "none",
            borderRadius: 4,
            cursor: isFilled ? "pointer" : "not-allowed",
          }}
        >
          Continue
        </button>
      </form>
    </main>
  );
}
