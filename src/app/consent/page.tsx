"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  detectFacesFromSource,
  saveStoredReferenceDescriptor,
  saveStoredReferencePhoto,
} from "@/lib/faceVerify";
import { setActiveScreenStream, stopActiveScreenStream } from "@/lib/screenShare";

type FaceSetupState =
  | "idle"
  | "checking"
  | "registered"
  | "no_face"
  | "multiple_faces"
  | "unavailable";

export default function ConsentPage() {
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const [cameraState, setCameraState] = useState<"idle" | "ready" | "denied">("idle");
  const [micState, setMicState] = useState<"idle" | "ready" | "denied">("idle");
  const [screenState, setScreenState] = useState<"idle" | "ready" | "denied">("idle");
  const [fullscreenState, setFullscreenState] = useState<"idle" | "ready">("idle");
  const [faceState, setFaceState] = useState<FaceSetupState>("idle");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const handoffScreenRef = useRef(false);

  const stopPreview = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (!handoffScreenRef.current) {
      stopActiveScreenStream();
      screenStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    const raw = sessionStorage.getItem("assessment_candidate");
    if (!raw) {
      router.replace("/");
    }

    const onFullscreenChange = () => {
      if (document.fullscreenElement) {
        setFullscreenState("ready");
      }
    };
    if (document.fullscreenElement) {
      setFullscreenState("ready");
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);

    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      stopPreview();
    };
  }, [router]);

  const captureReferenceFace = async () => {
    if (!videoRef.current) return;
    setFaceState("checking");

    // Capture a baseline JPEG photo (<100KB) for the reviewer's Candidate Photo slot
    try {
      const video = videoRef.current;
      if (video.readyState >= 2) {
        const canvas = document.createElement("canvas");
        canvas.width = 320;
        canvas.height = 180;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(video, 0, 0, 320, 180);
          saveStoredReferencePhoto(canvas.toDataURL("image/jpeg", 0.6));
        }
      }
    } catch {
      // Non-fatal; continue to face detection
    }

    const detection = await detectFacesFromSource(videoRef.current);
    if (!detection) {
      setFaceState("unavailable");
      return;
    }
    if (detection.faceCount === 0) {
      setFaceState("no_face");
      return;
    }
    if (detection.faceCount > 1) {
      setFaceState("multiple_faces");
      return;
    }
    if (detection.descriptor) {
      saveStoredReferenceDescriptor(detection.descriptor);
      setFaceState("registered");
    }
  };

  const handleEnableCamera = async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      setCameraState("denied");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 320, height: 180 },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraState("ready");
      await captureReferenceFace();
    } catch {
      setCameraState("denied");
    }
  };

  const handleEnableMic = async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      setMicState("denied");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      setMicState("ready");
    } catch {
      setMicState("denied");
    }
  };

  const handleShareScreen = async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getDisplayMedia !== "function"
    ) {
      setScreenState("denied");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      screenStreamRef.current = stream;
      setActiveScreenStream(stream);
      stream.getVideoTracks().forEach((track) => {
        track.onended = () => {
          setActiveScreenStream(null);
          setScreenState("idle");
        };
      });
      setScreenState("ready");
    } catch {
      setScreenState("denied");
    }
  };

  const handleEnterFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
      setFullscreenState("ready");
    } catch {
      // Browser may require a direct user gesture or deny in headless mode
    }
  };

  const canStart = agreed && cameraState === "ready" && micState === "ready";

  const handleContinue = async () => {
    if (!canStart) return;
    handoffScreenRef.current = screenState === "ready";
    stopPreview();
    sessionStorage.setItem("assessment_consent", "true");
    sessionStorage.setItem("assessment_mic_granted", "true");
    if (screenState === "ready") {
      sessionStorage.setItem("assessment_screen_shared", "true");
    }
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Assessment page will also enforce fullscreen overlay
    }
    router.push("/assessment");
  };

  return (
    <main className="page-shell-narrow" style={{ maxWidth: 640 }}>
      <div className="card">
        <div
          style={{
            display: "inline-flex",
            padding: "0.25rem 0.65rem",
            borderRadius: 9999,
            background: "#eff6ff",
            color: "#1d4ed8",
            fontSize: "0.78rem",
            fontWeight: 600,
            marginBottom: "0.85rem",
          }}
        >
          Step 2 of 2
        </div>
        <h1 style={{ margin: "0 0 0.5rem", fontSize: "1.65rem", letterSpacing: "-0.02em" }}>
          Assessment Monitoring Consent
        </h1>
        <p style={{ color: "var(--text-muted)", lineHeight: 1.6, marginTop: 0 }}>
          Before starting, grant camera, microphone, and fullscreen access and review the
          proctoring terms for this 15-minute assessment:
        </p>
        <ul style={{ color: "var(--text-muted)", lineHeight: 1.75, paddingLeft: "1.25rem" }}>
          <li>Periodic webcam snapshot frames are captured every 30 seconds.</li>
          <li>Microphone permission is required throughout the assessment.</li>
          <li>Fullscreen mode is enforced — exiting locks the editor until you return.</li>
          <li>Window focus, tab visibility changes, and clipboard paste sizes are recorded.</li>
        </ul>

        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", marginTop: "1.25rem" }}>
          {/* Camera Check */}
          <div className="card-subtle">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem" }}>
              <span style={{ fontSize: "0.92rem", color: "var(--text)" }}>
                <strong>1. Camera Access:</strong>{" "}
                {cameraState === "idle" && "Required before starting"}
                {cameraState === "ready" && "Camera ready"}
                {cameraState === "denied" && "Permission denied — allow in browser settings and retry"}
              </span>
              {cameraState !== "ready" ? (
                <button
                  type="button"
                  onClick={() => void handleEnableCamera()}
                  className="btn btn-secondary"
                  style={{ padding: "0.45rem 0.9rem", fontSize: "0.85rem", whiteSpace: "nowrap" }}
                >
                  Enable Camera
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void captureReferenceFace()}
                  className="btn btn-ghost"
                  style={{ whiteSpace: "nowrap" }}
                >
                  {faceState === "registered" ? "Re-capture Face" : "Capture Face"}
                </button>
              )}
            </div>

            {cameraState === "ready" && (
              <p
                style={{
                  margin: "0.5rem 0 0",
                  fontSize: "0.84rem",
                  fontWeight: 500,
                  color:
                    faceState === "registered"
                      ? "#166534"
                      : faceState === "no_face" || faceState === "multiple_faces"
                        ? "#b91c1c"
                        : "var(--text-muted)",
                }}
              >
                {faceState === "checking" && "Checking face in frame..."}
                {faceState === "registered" && "Face registered for identity verification."}
                {faceState === "no_face" && "No face detected — look at the camera and click Capture Face."}
                {faceState === "multiple_faces" && "Multiple faces detected — ensure only you are visible."}
                {faceState === "unavailable" && "Face models not loaded (public/models) — continuing with webcam snapshots."}
              </p>
            )}

            <video
              ref={videoRef}
              muted
              playsInline
              style={{
                display: cameraState === "ready" ? "block" : "none",
                width: 240,
                height: 135,
                marginTop: "0.85rem",
                borderRadius: 8,
                backgroundColor: "#0f172a",
                border: "1px solid var(--border-strong)",
              }}
            />
          </div>

          {/* Microphone Check */}
          <div className="card-subtle">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem" }}>
              <span style={{ fontSize: "0.92rem", color: "var(--text)" }}>
                <strong>2. Microphone Access:</strong>{" "}
                {micState === "idle" && "Required before starting"}
                {micState === "ready" && "Microphone ready"}
                {micState === "denied" && "Permission denied — allow in browser settings and retry"}
              </span>
              {micState !== "ready" && (
                <button
                  type="button"
                  onClick={() => void handleEnableMic()}
                  className="btn btn-secondary"
                  style={{ padding: "0.45rem 0.9rem", fontSize: "0.85rem", whiteSpace: "nowrap" }}
                >
                  Enable Microphone
                </button>
              )}
            </div>
          </div>

          {/* Screen Share Check */}
          <div className="card-subtle">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem" }}>
              <span style={{ fontSize: "0.92rem", color: "var(--text)" }}>
                <strong>3. Screen Sharing:</strong>{" "}
                {screenState === "idle" && "Share your screen before starting"}
                {screenState === "ready" && "Screen shared"}
                {screenState === "denied" && "Cancelled or denied — click Share Screen to retry"}
              </span>
              {screenState !== "ready" && (
                <button
                  type="button"
                  onClick={() => void handleShareScreen()}
                  className="btn btn-secondary"
                  style={{ padding: "0.45rem 0.9rem", fontSize: "0.85rem", whiteSpace: "nowrap" }}
                >
                  Share Screen
                </button>
              )}
            </div>
          </div>

          {/* Fullscreen Check */}
          <div className="card-subtle">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem" }}>
              <span style={{ fontSize: "0.92rem", color: "var(--text)" }}>
                <strong>4. Fullscreen Mode:</strong>{" "}
                {fullscreenState === "ready" ? "Fullscreen active" : "Will enter fullscreen on start"}
              </span>
              {fullscreenState !== "ready" && (
                <button
                  type="button"
                  onClick={() => void handleEnterFullscreen()}
                  className="btn btn-secondary"
                  style={{ padding: "0.45rem 0.9rem", fontSize: "0.85rem", whiteSpace: "nowrap" }}
                >
                  Enter Fullscreen
                </button>
              )}
            </div>
          </div>
        </div>

        <label
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: "0.6rem",
            margin: "1.5rem 0",
            cursor: "pointer",
            fontSize: "0.93rem",
            color: "var(--text)",
          }}
        >
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            style={{ marginTop: "0.2rem", width: 16, height: 16, accentColor: "var(--primary)" }}
          />
          <span>
            I acknowledge and consent to camera, microphone, and fullscreen monitoring during this assessment.
          </span>
        </label>

        <button
          type="button"
          disabled={!canStart}
          onClick={() => void handleContinue()}
          className="btn btn-primary"
          style={{ width: "100%" }}
        >
          Start Assessment
        </button>
      </div>
    </main>
  );
}
