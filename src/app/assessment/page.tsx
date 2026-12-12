"use client";

import { ClipboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CameraStatus, createIntegrityClient, IntegrityClient } from "@/lib/integrity";
import { loadStoredReferencePhoto } from "@/lib/faceVerify";
import { remainingMs } from "@/domain/timer";

type LanguageKey = "javascript" | "typescript" | "python" | "java" | "cpp";

interface LanguageOption {
  id: LanguageKey;
  label: string;
  starterCode: string;
}

const LANGUAGES: LanguageOption[] = [
  {
    id: "javascript",
    label: "JavaScript",
    starterCode: `/**
 * Complete the 'twoSum' function below.
 *
 * The function is expected to return an INTEGER_ARRAY.
 * @param {number[]} nums
 * @param {number} target
 * @returns {number[]}
 */
function twoSum(nums, target) {
  // Write your code here

}
`,
  },
  {
    id: "typescript",
    label: "TypeScript",
    starterCode: `function twoSum(nums: number[], target: number): number[] {
  // Write your code here
  return [];
}
`,
  },
  {
    id: "python",
    label: "Python 3",
    starterCode: `# Complete the 'twoSum' function below.
#
# The function is expected to return an INTEGER_ARRAY.
# The function accepts:
#  1. INTEGER_ARRAY nums
#  2. INTEGER target

def twoSum(nums, target):
    # Write your code here
    pass
`,
  },
  {
    id: "java",
    label: "Java",
    starterCode: `class Solution {
    public int[] twoSum(int[] nums, int target) {
        // Write your code here
        return new int[] {};
    }
}
`,
  },
  {
    id: "cpp",
    label: "C++",
    starterCode: `#include <vector>
using namespace std;

vector<int> twoSum(vector<int>& nums, int target) {
    // Write your code here
    return {};
}
`,
  },
];

interface SampleCase {
  label: string;
  nums: number[];
  target: number;
  expected: number[];
  explanation: string;
}

const SAMPLE_CASES: SampleCase[] = [
  {
    label: "Sample Case 0",
    nums: [2, 7, 11, 15],
    target: 9,
    expected: [0, 1],
    explanation: "Because nums[0] + nums[1] == 9, we return [0, 1].",
  },
  {
    label: "Sample Case 1",
    nums: [3, 2, 4],
    target: 6,
    expected: [1, 2],
    explanation: "Because nums[1] + nums[2] == 6, we return [1, 2].",
  },
];

interface RunResult {
  passed: boolean;
  input: string;
  actual: string;
  expected: string;
}

function formatCountdown(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export default function AssessmentPage() {
  const router = useRouter();
  const [language, setLanguage] = useState<LanguageKey>("javascript");
  const [code, setCode] = useState(LANGUAGES[0].starterCode);
  const [timeLeftMs, setTimeLeftMs] = useState<number | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>("initializing");
  const [isFullscreen, setIsFullscreen] = useState(true);
  const [editorTheme, setEditorTheme] = useState<"day" | "night">("day");
  const [activeTab, setActiveTab] = useState<"results" | "custom">("results");
  const [customInput, setCustomInput] = useState("nums = [2,7,11,15]\ntarget = 9");
  const [runStatus, setRunStatus] = useState<string | null>(null);
  const [runResults, setRunResults] = useState<RunResult[]>([]);
  const [runError, setRunError] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [submitting, setSubmitting] = useState(false);
  const [expired, setExpired] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState("");

  const noticeTimerRef = useRef<number | null>(null);
  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 4000);
  }, []);

  const codeRef = useRef(code);
  codeRef.current = code;

  const submittedRef = useRef(false);
  const wasFullscreenRef = useRef(false);
  const startInFlightRef = useRef<Promise<{ token: string; expiresAt: string } | null> | null>(null);
  const clientRef = useRef<IntegrityClient | null>(null);
  const tokenRef = useRef<string | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const lineCount = useMemo(() => Math.max(1, code.split("\n").length), [code]);

  useEffect(() => {
    const savedTheme = localStorage.getItem("assessment_editor_theme");
    if (savedTheme === "day" || savedTheme === "night") {
      setEditorTheme(savedTheme);
    }

    const syncFullscreen = () => {
      const active = Boolean(document.fullscreenElement);
      if (wasFullscreenRef.current && !active && !submittedRef.current) {
        clientRef.current?.recordFullscreenExit();
      }
      wasFullscreenRef.current = active;
      setIsFullscreen(active);
    };
    syncFullscreen();
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
    };
  }, []);

  const toggleEditorTheme = () => {
    setEditorTheme((prev) => {
      const next = prev === "night" ? "day" : "night";
      localStorage.setItem("assessment_editor_theme", next);
      return next;
    });
  };

  const handleLanguageChange = (nextLang: LanguageKey) => {
    setLanguage(nextLang);
    const option = LANGUAGES.find((l) => l.id === nextLang);
    if (option) {
      setCode(option.starterCode);
      setRunResults([]);
      setRunError(null);
      setRunStatus(null);
    }
  };

  const handleRunCode = () => {
    setActiveTab("results");
    setRunError(null);
    setRunResults([]);

    if (language !== "javascript") {
      setRunStatus(
        `In-browser execution is available for JavaScript only. Your ${
          LANGUAGES.find((l) => l.id === language)?.label ?? language
        } code will be saved on Submit.`
      );
      return;
    }

    try {
      const fn = new Function(
        `${codeRef.current}\nif (typeof twoSum !== "function") { throw new Error("Please define a function named twoSum(nums, target)."); }\nreturn twoSum;`
      )() as (nums: number[], target: number) => unknown;

      const results: RunResult[] = SAMPLE_CASES.map((sc) => {
        const output = fn([...sc.nums], sc.target);
        const actualStr = JSON.stringify(output);
        const expectedStr = JSON.stringify(sc.expected);
        return {
          passed: actualStr === expectedStr,
          input: `nums = ${JSON.stringify(sc.nums)}, target = ${sc.target}`,
          actual: actualStr ?? "undefined",
          expected: expectedStr,
        };
      });

      const passedCount = results.filter((r) => r.passed).length;
      setRunResults(results);
      setRunStatus(
        passedCount === results.length
          ? `Compiled successfully. ${passedCount}/${results.length} sample test cases passed.`
          : `Executed. ${passedCount}/${results.length} sample test cases passed.`
      );
    } catch (err) {
      setRunStatus("Runtime / Compilation Error");
      setRunError(err instanceof Error ? err.message : String(err));
    }
  };

  const performSubmit = useCallback(async () => {
    if (submittedRef.current || !tokenRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);

    try {
      await clientRef.current?.flush(false);
      clientRef.current?.stop();

      const res = await fetch("/api/sessions/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${tokenRef.current}`,
        },
        body: JSON.stringify({ code: codeRef.current }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to submit assessment.");
        submittedRef.current = false;
        setSubmitting(false);
        return;
      }

      clientRef.current?.clearQueue();
      sessionStorage.setItem(
        "assessment_result",
        JSON.stringify({ status: data.status, late: data.late })
      );
      sessionStorage.removeItem("assessment_token");
      sessionStorage.removeItem("assessment_expiresAt");
      sessionStorage.removeItem("assessment_face_photo");
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
      router.push("/submitted");
    } catch {
      setError("Network error while submitting. Please try again.");
      submittedRef.current = false;
      setSubmitting(false);
    }
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    let countdownId: number | undefined;

    async function init() {
      const candidateRaw = sessionStorage.getItem("assessment_candidate");
      if (!candidateRaw) {
        router.replace("/");
        return;
      }

      if (sessionStorage.getItem("assessment_consent") !== "true") {
        router.replace("/consent");
        return;
      }

      let token = sessionStorage.getItem("assessment_token");
      let expiresAt = sessionStorage.getItem("assessment_expiresAt");

      if (!token || !expiresAt) {
        const candidate = JSON.parse(candidateRaw) as { name: string; email: string };
        const referencePhoto = loadStoredReferencePhoto();
        if (!startInFlightRef.current) {
          startInFlightRef.current = fetch("/api/sessions/start", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...candidate,
              ...(referencePhoto ? { referencePhoto } : {}),
            }),
          }).then(async (res) => {
            if (!res.ok) {
              const data = await res.json().catch(() => ({}));
              throw new Error(data.error ?? "Failed to start session.");
            }
            return (await res.json()) as { token: string; expiresAt: string };
          });
        }

        let data: { token: string; expiresAt: string } | null = null;
        try {
          data = await startInFlightRef.current;
        } catch (err) {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : "Failed to start session.");
          }
          return;
        }

        if (!data) return;
        token = data.token;
        expiresAt = data.expiresAt;
        sessionStorage.setItem("assessment_token", token);
        sessionStorage.setItem("assessment_expiresAt", expiresAt);
      }

      if (cancelled) return;

      tokenRef.current = token;
      const integrity = createIntegrityClient(token, {
        onCameraStatus: setCameraStatus,
        onNotice: showNotice,
      });
      clientRef.current = integrity;
      setSessionReady(true);

      const tick = () => {
        const rem = remainingMs(expiresAt!);
        setTimeLeftMs(rem);
        if (rem <= 0) {
          setExpired(true);
          if (countdownId !== undefined) window.clearInterval(countdownId);
          void performSubmit();
        }
      };

      tick();
      countdownId = window.setInterval(tick, 500);
    }

    void init();

    return () => {
      cancelled = true;
      if (countdownId !== undefined) window.clearInterval(countdownId);
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
      clientRef.current?.stop();
    };
  }, [performSubmit, router, showNotice]);

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData?.getData("text") ?? "";
    clientRef.current?.recordPaste(pasted);
  };

  const updateCursor = (el: HTMLTextAreaElement) => {
    const before = el.value.slice(0, el.selectionStart);
    const lines = before.split("\n");
    setCursorPos({ line: lines.length, col: lines[lines.length - 1].length + 1 });
  };

  const isNight = editorTheme === "night";
  const cameraBlocked = cameraStatus === "revoked" || cameraStatus === "denied";
  const fullscreenBlocked = sessionReady && !expired && !submitting && !isFullscreen;

  const enterFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
      setIsFullscreen(true);
    } catch {
      // Browser may block programmatic fullscreen without gesture
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked by browser policy
    }
  };

  return (
    <div
      style={{
        display: "flex",
        height: "100vh",
        width: "100vw",
        overflow: "hidden",
        backgroundColor: "#f3f4f6",
        color: "#111827",
      }}
    >
      {/* Non-blocking Proctoring Status Toast */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "fixed",
            top: 16,
            right: 16,
            zIndex: 60,
            backgroundColor: "#fffbeb",
            border: "1px solid #f59e0b",
            color: "#92400e",
            padding: "0.6rem 1rem",
            borderRadius: 8,
            fontSize: "0.84rem",
            fontWeight: 600,
            boxShadow: "0 8px 20px -6px rgba(15, 23, 42, 0.2)",
          }}
        >
          {notice}
        </div>
      )}

      {/* Fullscreen Blocking Overlay */}
      {fullscreenBlocked && !cameraBlocked && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Fullscreen mode required"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 49,
            backgroundColor: "rgba(15, 23, 42, 0.82)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
        >
          <div className="card" style={{ maxWidth: 440, textAlign: "center" }}>
            <h2 style={{ margin: "0 0 0.5rem", color: "#b45309" }}>
              Fullscreen Mode Required
            </h2>
            <p style={{ margin: "0 0 1.25rem", color: "var(--text-muted)", lineHeight: 1.55 }}>
              You exited fullscreen mode. The server timer is still running. Please
              re-enter fullscreen mode to continue your assessment.
            </p>
            <button
              type="button"
              onClick={() => void enterFullscreen()}
              className="btn btn-primary"
              style={{ width: "100%" }}
            >
              Enter Fullscreen Mode
            </button>
          </div>
        </div>
      )}

      {/* Camera Revocation Blocking Overlay */}
      {cameraBlocked && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Camera access required"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 50,
            backgroundColor: "rgba(15, 23, 42, 0.78)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
        >
          <div className="card" style={{ maxWidth: 440, textAlign: "center" }}>
            <h2 style={{ margin: "0 0 0.5rem", color: "var(--danger)" }}>
              Camera Access Lost
            </h2>
            <p style={{ margin: "0 0 1.25rem", color: "var(--text-muted)", lineHeight: 1.55 }}>
              Camera access is required during this assessment. The server timer is still
              running. Please re-enable your camera in browser settings and click below to
              continue.
            </p>
            <button
              type="button"
              onClick={() => void clientRef.current?.retryCamera()}
              className="btn btn-primary"
              style={{ width: "100%" }}
            >
              Re-enable Camera
            </button>
          </div>
        </div>
      )}

      {/* Left Rail (HackerRank style) */}
      <aside
        style={{
          width: 60,
          flexShrink: 0,
          backgroundColor: "#ffffff",
          borderRight: "1px solid #e5e7eb",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          padding: "0.75rem 0",
          gap: "0.75rem",
        }}
      >
        <div
          data-testid="countdown-timer"
          style={{
            fontSize: "0.75rem",
            fontWeight: 700,
            fontVariantNumeric: "tabular-nums",
            textAlign: "center",
            padding: "0.35rem 0.25rem",
            borderRadius: 6,
            width: 48,
            backgroundColor: timeLeftMs !== null && timeLeftMs < 60_000 ? "#fee2e2" : "#f3f4f6",
            color: timeLeftMs !== null && timeLeftMs < 60_000 ? "#dc2626" : "#111827",
          }}
        >
          {timeLeftMs === null ? "--:--" : formatCountdown(timeLeftMs)}
        </div>

        <div
          style={{
            width: "100%",
            padding: "0.5rem 0",
            textAlign: "center",
            fontSize: "0.68rem",
            fontWeight: 700,
            color: "#374151",
            borderTop: "1px solid #e5e7eb",
            borderBottom: "1px solid #e5e7eb",
          }}
        >
          ALL
        </div>

        <div
          style={{
            width: 42,
            height: 36,
            borderRadius: 4,
            backgroundColor: "#111827",
            color: "#ffffff",
            fontWeight: 700,
            fontSize: "0.9rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          1
        </div>

        <div
          title={`Camera: ${cameraStatus}`}
          style={{
            marginTop: "auto",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "0.2rem",
            fontSize: "0.65rem",
            fontWeight: 600,
            color:
              cameraStatus === "live"
                ? "#166534"
                : cameraBlocked
                  ? "#dc2626"
                  : "#92400e",
          }}
        >
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: "50%",
              backgroundColor:
                cameraStatus === "live"
                  ? "#16a34a"
                  : cameraBlocked
                    ? "#dc2626"
                    : "#f59e0b",
            }}
          />
          {cameraStatus === "live" ? "CAM" : cameraBlocked ? "OFF" : "..."}
        </div>
      </aside>

      {/* Problem Description Pane */}
      <section
        style={{
          width: "38%",
          minWidth: 300,
          maxWidth: 520,
          height: "100%",
          overflowY: "auto",
          backgroundColor: "#ffffff",
          borderRight: "1px solid #d1d5db",
          padding: "1.25rem 1.5rem 2.5rem",
          fontSize: "0.9rem",
          lineHeight: 1.6,
        }}
      >
        <h1 style={{ margin: "0 0 0.75rem", fontSize: "1.3rem", fontWeight: 700 }}>
          1. Two Sum
        </h1>
        <p style={{ margin: "0 0 1rem", color: "#374151" }}>
          Given an array of integers <code>nums</code> and an integer <code>target</code>,
          return the indices of the two numbers such that they add up to{" "}
          <code>target</code>. You may assume that each input has exactly one solution,
          and you may not use the same element twice.
        </p>

        <h3 style={{ fontSize: "0.92rem", margin: "1.1rem 0 0.35rem" }}>Example</h3>
        <div
          style={{
            backgroundColor: "#f8fafc",
            border: "1px solid #e2e8f0",
            borderRadius: 4,
            padding: "0.65rem 0.85rem",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            fontSize: "0.82rem",
          }}
        >
          nums = [2, 7, 11, 15], target = 9 → [0, 1]
        </div>
        <p style={{ margin: "0.4rem 0 0", color: "#4b5563", fontSize: "0.86rem" }}>
          The numbers at indices 0 and 1 are 2 and 7, and 2 + 7 = 9.
        </p>

        <h3 style={{ fontSize: "0.92rem", margin: "1.2rem 0 0.35rem" }}>
          Function Description
        </h3>
        <p style={{ margin: "0 0 0.5rem", color: "#374151" }}>
          Complete the function <code>twoSum</code> in the editor below.
        </p>
        <p style={{ margin: "0 0 0.25rem", color: "#374151", fontWeight: 600 }}>
          <code>twoSum</code> has the following parameter(s):
        </p>
        <ul style={{ margin: "0.2rem 0 0.65rem", paddingLeft: "1.2rem", color: "#374151" }}>
          <li>
            <code>int nums[n]</code>: array of integers
          </li>
          <li>
            <code>int target</code>: target sum
          </li>
        </ul>
        <p style={{ margin: "0 0 0.2rem", fontWeight: 600 }}>Returns</p>
        <p style={{ margin: 0, color: "#374151" }}>
          <code>int[2]</code>: indices of the two numbers that add up to{" "}
          <code>target</code>.
        </p>

        <h3 style={{ fontSize: "0.92rem", margin: "1.2rem 0 0.35rem" }}>Constraints</h3>
        <ul style={{ margin: 0, paddingLeft: "1.2rem", color: "#374151" }}>
          <li>2 ≤ nums.length ≤ 10⁴</li>
          <li>-10⁹ ≤ nums[i] ≤ 10⁹</li>
          <li>-10⁹ ≤ target ≤ 10⁹</li>
          <li>Only one valid answer exists.</li>
        </ul>

        {SAMPLE_CASES.map((sc) => (
          <div key={sc.label} style={{ marginTop: "1.15rem" }}>
            <div
              style={{
                backgroundColor: "#334155",
                color: "#ffffff",
                padding: "0.45rem 0.75rem",
                fontSize: "0.84rem",
                fontWeight: 600,
                borderRadius: "4px 4px 0 0",
              }}
            >
              {sc.label}
            </div>
            <div
              style={{
                border: "1px solid #cbd5e1",
                borderTop: "none",
                borderRadius: "0 0 4px 4px",
                padding: "0.75rem",
                backgroundColor: "#ffffff",
              }}
            >
              <div style={{ fontSize: "0.78rem", fontWeight: 700, marginBottom: "0.25rem" }}>
                Sample Input
              </div>
              <pre
                style={{
                  margin: "0 0 0.6rem",
                  padding: "0.5rem 0.65rem",
                  backgroundColor: "#f1f5f9",
                  borderRadius: 4,
                  fontSize: "0.8rem",
                }}
              >
                {`nums = ${JSON.stringify(sc.nums)}\ntarget = ${sc.target}`}
              </pre>
              <div style={{ fontSize: "0.78rem", fontWeight: 700, marginBottom: "0.25rem" }}>
                Sample Output
              </div>
              <pre
                style={{
                  margin: "0 0 0.6rem",
                  padding: "0.5rem 0.65rem",
                  backgroundColor: "#f1f5f9",
                  borderRadius: 4,
                  fontSize: "0.8rem",
                }}
              >
                {JSON.stringify(sc.expected)}
              </pre>
              <div style={{ fontSize: "0.78rem", fontWeight: 700, marginBottom: "0.2rem" }}>
                Explanation
              </div>
              <p style={{ margin: 0, fontSize: "0.82rem", color: "#475569" }}>
                {sc.explanation}
              </p>
            </div>
          </div>
        ))}
      </section>

      {/* Right Pane: Editor + Console */}
      <section
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          height: "100%",
          minWidth: 0,
          backgroundColor: isNight ? "#0f172a" : "#ffffff",
        }}
      >
        {/* Top Editor Toolbar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0.45rem 0.9rem",
            borderBottom: isNight ? "1px solid #334155" : "1px solid #d1d5db",
            backgroundColor: isNight ? "#1e293b" : "#f8fafc",
            gap: "0.75rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <label
              htmlFor="language-select"
              style={{
                fontSize: "0.8rem",
                fontWeight: 600,
                color: isNight ? "#cbd5e1" : "#475569",
              }}
            >
              Language
            </label>
            <select
              id="language-select"
              value={language}
              onChange={(e) => handleLanguageChange(e.target.value as LanguageKey)}
              style={{
                padding: "0.3rem 0.55rem",
                fontSize: "0.82rem",
                fontWeight: 600,
                borderRadius: 4,
                border: isNight ? "1px solid #475569" : "1px solid #cbd5e1",
                backgroundColor: isNight ? "#0f172a" : "#ffffff",
                color: isNight ? "#f1f5f9" : "#0f172a",
              }}
            >
              {LANGUAGES.map((lang) => (
                <option key={lang.id} value={lang.id}>
                  {lang.label}
                </option>
              ))}
            </select>
            <span
              style={{
                fontSize: "0.75rem",
                color: isNight ? "#94a3b8" : "#64748b",
              }}
            >
              Autocomplete Disabled
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-label="Toggle fullscreen"
              style={{
                padding: "0.28rem 0.65rem",
                fontSize: "0.76rem",
                fontWeight: 600,
                borderRadius: 4,
                cursor: "pointer",
                border: isNight ? "1px solid #475569" : "1px solid #cbd5e1",
                backgroundColor: isNight ? "#0f172a" : "#ffffff",
                color: isNight ? "#e2e8f0" : "#0f172a",
              }}
            >
              Fullscreen
            </button>
            <button
              type="button"
              onClick={toggleEditorTheme}
              aria-label="Toggle editor theme"
              style={{
                padding: "0.28rem 0.65rem",
                fontSize: "0.76rem",
                fontWeight: 600,
                borderRadius: 4,
                cursor: "pointer",
                border: isNight ? "1px solid #475569" : "1px solid #cbd5e1",
                backgroundColor: isNight ? "#0f172a" : "#ffffff",
                color: isNight ? "#e2e8f0" : "#0f172a",
              }}
            >
              {isNight ? "Day Mode" : "Night Mode"}
            </button>
          </div>
        </div>

        {/* Code Editor with Line Gutter */}
        <div
          style={{
            flex: 1,
            display: "flex",
            minHeight: 200,
            overflow: "hidden",
            backgroundColor: isNight ? "#0f172a" : "#ffffff",
          }}
        >
          <div
            ref={gutterRef}
            aria-hidden="true"
            style={{
              width: 44,
              flexShrink: 0,
              overflow: "hidden",
              padding: "0.75rem 0.5rem",
              textAlign: "right",
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
              fontSize: "0.88rem",
              lineHeight: "1.55",
              color: isNight ? "#64748b" : "#94a3b8",
              backgroundColor: isNight ? "#0f172a" : "#f8fafc",
              borderRight: isNight ? "1px solid #1e293b" : "1px solid #e2e8f0",
              userSelect: "none",
            }}
          >
            {Array.from({ length: lineCount }, (_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
          <textarea
            aria-label="Code editor"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              updateCursor(e.target);
            }}
            onClick={(e) => updateCursor(e.currentTarget)}
            onKeyUp={(e) => updateCursor(e.currentTarget)}
            onScroll={(e) => {
              if (gutterRef.current) {
                gutterRef.current.scrollTop = e.currentTarget.scrollTop;
              }
            }}
            onPaste={handlePaste}
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            disabled={!sessionReady || expired || submitting || cameraBlocked || fullscreenBlocked}
            placeholder="// Write your solution here..."
            style={{
              flex: 1,
              width: "100%",
              height: "100%",
              resize: "none",
              border: "none",
              outline: "none",
              padding: "0.75rem 1rem",
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
              fontSize: "0.88rem",
              lineHeight: "1.55",
              backgroundColor: isNight ? "#0f172a" : "#ffffff",
              color: isNight ? "#e2e8f0" : "#0f172a",
              caretColor: isNight ? "#60a5fa" : "#2563eb",
              opacity:
                !sessionReady || expired || submitting || cameraBlocked || fullscreenBlocked
                  ? 0.65
                  : 1,
            }}
          />
        </div>

        {/* Status Bar */}
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            padding: "0.2rem 0.9rem",
            fontSize: "0.72rem",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            color: isNight ? "#94a3b8" : "#64748b",
            backgroundColor: isNight ? "#1e293b" : "#f8fafc",
            borderTop: isNight ? "1px solid #334155" : "1px solid #e2e8f0",
            borderBottom: isNight ? "1px solid #334155" : "1px solid #d1d5db",
          }}
        >
          Line: {cursorPos.line} Col: {cursorPos.col}
        </div>

        {/* Bottom Console Tabs + Action Buttons */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: "#f8fafc",
            borderBottom: "1px solid #d1d5db",
          }}
        >
          <div style={{ display: "flex" }}>
            <button
              type="button"
              onClick={() => setActiveTab("results")}
              style={{
                padding: "0.65rem 1.25rem",
                fontSize: "0.84rem",
                fontWeight: 600,
                border: "none",
                borderBottom: activeTab === "results" ? "2px solid #0f172a" : "2px solid transparent",
                backgroundColor: activeTab === "results" ? "#ffffff" : "transparent",
                color: activeTab === "results" ? "#0f172a" : "#64748b",
                cursor: "pointer",
              }}
            >
              Test Results
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("custom")}
              style={{
                padding: "0.65rem 1.25rem",
                fontSize: "0.84rem",
                fontWeight: 600,
                border: "none",
                borderBottom: activeTab === "custom" ? "2px solid #0f172a" : "2px solid transparent",
                backgroundColor: activeTab === "custom" ? "#ffffff" : "transparent",
                color: activeTab === "custom" ? "#0f172a" : "#64748b",
                cursor: "pointer",
              }}
            >
              Custom Input
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 0 }}>
            <button
              type="button"
              disabled={!sessionReady || expired || submitting}
              onClick={handleRunCode}
              style={{
                padding: "0.65rem 1.25rem",
                fontSize: "0.85rem",
                fontWeight: 700,
                border: "none",
                backgroundColor: "#0284c7",
                color: "#ffffff",
                cursor: !sessionReady || expired || submitting ? "not-allowed" : "pointer",
                opacity: !sessionReady || expired || submitting ? 0.6 : 1,
              }}
            >
              Run Code
            </button>
            <button
              type="button"
              disabled={!sessionReady || submitting || expired}
              onClick={() => void performSubmit()}
              style={{
                padding: "0.65rem 1.4rem",
                fontSize: "0.85rem",
                fontWeight: 700,
                border: "none",
                backgroundColor: "#16a34a",
                color: "#ffffff",
                cursor: !sessionReady || submitting || expired ? "not-allowed" : "pointer",
                opacity: !sessionReady || submitting || expired ? 0.6 : 1,
              }}
            >
              {submitting ? "Submitting..." : "Submit"}
            </button>
          </div>
        </div>

        {/* Console Output Area */}
        <div
          style={{
            height: 210,
            overflowY: "auto",
            backgroundColor: "#ffffff",
            padding: "0.85rem 1.15rem",
            fontSize: "0.84rem",
          }}
        >
          {error && (
            <p role="alert" style={{ color: "#dc2626", margin: "0 0 0.6rem", fontWeight: 600 }}>
              {error}
            </p>
          )}

          {activeTab === "custom" ? (
            <div>
              <label
                htmlFor="custom-input"
                style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, marginBottom: "0.35rem" }}
              >
                Input (stdin)
              </label>
              <textarea
                id="custom-input"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                rows={5}
                style={{
                  width: "100%",
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                  fontSize: "0.82rem",
                  padding: "0.55rem",
                  border: "1px solid #cbd5e1",
                  borderRadius: 4,
                  backgroundColor: "#f8fafc",
                }}
              />
            </div>
          ) : (
            <div>
              {!runStatus && (
                <p style={{ margin: 0, color: "#64748b" }}>
                  Click <strong>Run Code</strong> to test your solution against the sample cases.
                </p>
              )}
              {runStatus && (
                <p
                  style={{
                    margin: "0 0 0.65rem",
                    fontWeight: 700,
                    color: runError
                      ? "#dc2626"
                      : runResults.length > 0 && runResults.every((r) => r.passed)
                        ? "#166534"
                        : "#0f172a",
                  }}
                >
                  {runStatus}
                </p>
              )}
              {runError && (
                <pre
                  style={{
                    margin: 0,
                    padding: "0.6rem",
                    backgroundColor: "#fef2f2",
                    border: "1px solid #fecaca",
                    color: "#991b1b",
                    borderRadius: 4,
                    fontSize: "0.8rem",
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {runError}
                </pre>
              )}
              {runResults.map((r, idx) => (
                <div
                  key={idx}
                  style={{
                    border: `1px solid ${r.passed ? "#bbf7d0" : "#fecaca"}`,
                    backgroundColor: r.passed ? "#f0fdf4" : "#fef2f2",
                    borderRadius: 4,
                    padding: "0.55rem 0.75rem",
                    marginBottom: "0.5rem",
                    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                    fontSize: "0.78rem",
                  }}
                >
                  <div
                    style={{
                      fontWeight: 700,
                      marginBottom: "0.25rem",
                      color: r.passed ? "#166534" : "#991b1b",
                    }}
                  >
                    Sample Case {idx}: {r.passed ? "Passed" : "Failed"}
                  </div>
                  <div>Input: {r.input}</div>
                  <div>Your Output: {r.actual}</div>
                  <div>Expected Output: {r.expected}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
