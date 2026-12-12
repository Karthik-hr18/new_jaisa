"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { detectFacesFromSource, saveStoredReferenceDescriptor } from "@/lib/faceVerify";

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
  const [faceState, setFaceState] = useState<FaceSetupState>("idle");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopPreview = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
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
    return () => {
      stopPreview();
    };
  }, [router]);

  const captureReferenceFace = async () => {
    if (!videoRef.current) return;
    setFaceState("checking");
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

  const handleContinue = () => {
    if (!agreed) return;
    stopPreview();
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

      <div
        style={{
          border: "1px solid #e5e7eb",
          borderRadius: 6,
          padding: "1rem",
          marginTop: "1rem",
          backgroundColor: "#f9fafb",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem" }}>
          <span style={{ fontSize: "0.95rem", color: "#111827" }}>
            <strong>Webcam Check:</strong>{" "}
            {cameraState === "idle" && "Not checked yet"}
            {cameraState === "ready" && "Camera ready"}
            {cameraState === "denied" && "Unavailable — placeholder snapshots will be used"}
          </span>
          {cameraState !== "ready" ? (
            <button
              type="button"
              onClick={() => void handleEnableCamera()}
              style={{
                padding: "0.45rem 0.9rem",
                fontSize: "0.9rem",
                backgroundColor: "#111827",
                color: "#ffffff",
                border: "none",
                borderRadius: 4,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              Enable Camera
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void captureReferenceFace()}
              style={{
                padding: "0.45rem 0.9rem",
                fontSize: "0.85rem",
                backgroundColor: "#374151",
                color: "#ffffff",
                border: "none",
                borderRadius: 4,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {faceState === "registered" ? "Re-capture Face" : "Capture Face"}
            </button>
          )}
        </div>

        {cameraState === "ready" && (
          <p style={{ margin: "0.5rem 0 0 0", fontSize: "0.85rem", color: faceState === "registered" ? "#166534" : faceState === "no_face" || faceState === "multiple_faces" ? "#b91c1c" : "#4b5563" }}>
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
            marginTop: "0.75rem",
            borderRadius: 4,
            backgroundColor: "#111827",
          }}
        />
      </div>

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
