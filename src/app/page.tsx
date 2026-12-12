"use client";

import { FormEvent, useState } from "react";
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
    <main className="page-shell-narrow">
      <div className="card">
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.4rem",
            padding: "0.25rem 0.65rem",
            borderRadius: 9999,
            background: "#eff6ff",
            color: "#1d4ed8",
            fontSize: "0.78rem",
            fontWeight: 600,
            marginBottom: "1rem",
          }}
        >
          15-Minute Timed Assessment
        </div>

        <h1 style={{ margin: "0 0 0.4rem", fontSize: "1.75rem", letterSpacing: "-0.02em" }}>
          Proctored Coding Assessment
        </h1>
        <p style={{ margin: "0 0 1.75rem", color: "var(--text-muted)", lineHeight: 1.55 }}>
          Enter your name and email to continue to the consent &amp; camera check.
        </p>

        <form
          onSubmit={handleSubmit}
          noValidate
          style={{ display: "flex", flexDirection: "column", gap: "1.15rem" }}
        >
          <div>
            <label
              htmlFor="candidate-name"
              style={{ display: "block", fontSize: "0.875rem", fontWeight: 600, marginBottom: "0.35rem" }}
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
              style={{ display: "block", fontSize: "0.875rem", fontWeight: 600, marginBottom: "0.35rem" }}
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
            className="btn btn-primary"
            style={{ width: "100%", marginTop: "0.25rem" }}
          >
            Continue
          </button>
        </form>
      </div>
    </main>
  );
}
