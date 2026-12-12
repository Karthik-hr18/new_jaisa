"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function HomePage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [touched, setTouched] = useState<{ name: boolean; email: boolean }>({
    name: false,
    email: false,
  });

  const nameError =
    touched.name && !name.trim() ? "Full name is required." : "";

  const emailError = !touched.email
    ? ""
    : !email.trim()
      ? "Email address is required."
      : !EMAIL_REGEX.test(email.trim())
        ? "Please enter a valid email address (e.g. jane@example.com)."
        : "";

  const isFilled = name.trim().length > 0 && email.trim().length > 0;
  const isValid = isFilled && EMAIL_REGEX.test(email.trim());

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setTouched({ name: true, email: true });
    if (!isValid) return;

    sessionStorage.setItem(
      "assessment_candidate",
      JSON.stringify({ name: name.trim(), email: email.trim() })
    );
    router.push("/consent");
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", backgroundColor: "#f8fafc" }}>
      {/* Top Bar */}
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
            AssessPro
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
          Reviewer Dashboard
        </Link>
      </header>

      {/* Main Split Content */}
      <main
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "2.5rem 1.5rem",
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: 960,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
            borderRadius: 12,
            overflow: "hidden",
            border: "1px solid #cbd5e1",
            backgroundColor: "#ffffff",
            boxShadow: "0 16px 40px -20px rgba(15, 23, 42, 0.2)",
          }}
        >
          {/* Left Panel: Assessment Overview */}
          <section
            style={{
              background: "linear-gradient(160deg, #eff6ff 0%, #f0f9ff 55%, #f0fdf4 100%)",
              color: "#0f172a",
              padding: "2.5rem 2.25rem",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: "2rem",
              borderRight: "1px solid #e2e8f0",
            }}
          >
            <div>
              <div
                style={{
                  display: "inline-flex",
                  padding: "0.28rem 0.7rem",
                  borderRadius: 9999,
                  backgroundColor: "#dbeafe",
                  color: "#1d4ed8",
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  letterSpacing: "0.03em",
                  textTransform: "uppercase",
                  marginBottom: "1rem",
                }}
              >
                Technical Assessment
              </div>
              <h1
                style={{
                  margin: "0 0 0.75rem",
                  fontSize: "1.95rem",
                  lineHeight: 1.2,
                  letterSpacing: "-0.02em",
                  color: "#0f172a",
                }}
              >
                Proctored Coding Assessment
              </h1>
              <p style={{ margin: 0, color: "#475569", lineHeight: 1.6, fontSize: "0.95rem" }}>
                Complete a single-question timed coding challenge inside a monitored,
                fullscreen workspace. Your progress and submission are recorded automatically.
              </p>
            </div>

            <div style={{ display: "grid", gap: "0.85rem" }}>
              {[
                { label: "Duration", value: "15 Minutes (server-timed)" },
                { label: "Format", value: "1 Algorithmic Problem (Two Sum)" },
                { label: "Requirements", value: "Webcam, Mic, Screen & Fullscreen" },
                { label: "Auto-Submit", value: "Triggers cleanly at 00:00" },
              ].map((item) => (
                <div
                  key={item.label}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    paddingBottom: "0.6rem",
                    borderBottom: "1px solid #dbeafe",
                    fontSize: "0.85rem",
                  }}
                >
                  <span style={{ color: "#64748b" }}>{item.label}</span>
                  <span style={{ fontWeight: 600, color: "#0f172a" }}>{item.value}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Right Panel: Candidate Entry Form */}
          <section style={{ padding: "2.5rem 2.25rem", display: "flex", flexDirection: "column", justifyContent: "center" }}>
            <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "0.4rem" }}>
              Step 1 of 2
            </div>
            <h2 style={{ margin: "0 0 0.4rem", fontSize: "1.45rem", color: "#0f172a" }}>
              Candidate Sign-In
            </h2>
            <p style={{ margin: "0 0 1.75rem", color: "#64748b", fontSize: "0.9rem" }}>
              Enter your name and email to proceed to the system &amp; camera check.
            </p>

            <form
              onSubmit={handleSubmit}
              noValidate
              style={{ display: "flex", flexDirection: "column", gap: "1.15rem" }}
            >
              <div>
                <label
                  htmlFor="candidate-name"
                  style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: "0.35rem", color: "#1e293b" }}
                >
                  Full Name <span style={{ color: "var(--danger)" }}>*</span>
                </label>
                <input
                  id="candidate-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onBlur={() => setTouched((prev) => ({ ...prev, name: true }))}
                  placeholder="Jane Doe"
                  aria-invalid={Boolean(nameError)}
                  className={`input-field${nameError ? " input-error" : ""}`}
                />
                {nameError && (
                  <p role="alert" className="field-error">
                    {nameError}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="candidate-email"
                  style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: "0.35rem", color: "#1e293b" }}
                >
                  Email <span style={{ color: "var(--danger)" }}>*</span>
                </label>
                <input
                  id="candidate-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
                  placeholder="jane@example.com"
                  aria-invalid={Boolean(emailError)}
                  className={`input-field${emailError ? " input-error" : ""}`}
                />
                {emailError && (
                  <p role="alert" className="field-error">
                    {emailError}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={!isFilled}
                className="btn btn-success"
                style={{ width: "100%", marginTop: "0.4rem", padding: "0.78rem 1.25rem" }}
              >
                Continue
              </button>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
}
