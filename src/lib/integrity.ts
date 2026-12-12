import {
  FLUSH_INTERVAL_MS,
  MAX_EVENTS_PER_BATCH,
  PASTE_CHAR_FLAG_THRESHOLD,
  SNAPSHOT_INTERVAL_MS,
} from "@/domain/constants";
import {
  compareFaceDescriptor,
  detectFacesFromSource,
  loadStoredReferenceDescriptor,
} from "./faceVerify";
import { detectProhibitedObjects, loadObjectModel } from "./objectDetect";
import { getActiveScreenStream, stopActiveScreenStream } from "./screenShare";

export interface QueuedEvent {
  type:
    | "integrity_blur"
    | "integrity_focus"
    | "clipboard_paste"
    | "snapshot"
    | "camera_revoked"
    | "fullscreen_exit";
  clientTime: string;
  data: Record<string, unknown>;
}

export type CameraStatus = "initializing" | "live" | "revoked" | "denied";

const QUEUE_STORAGE_KEY = "assessment_telemetry_queue";
const SNAPSHOT_WIDTH = 320;
const SNAPSHOT_HEIGHT = 180;
const DARK_FRAME_LUMA_THRESHOLD = 20;
const EVENT_SNAPSHOT_COOLDOWN_MS = 10 * 1000;
const FAST_WATCH_INTERVAL_MS = 4 * 1000;

function loadQueue(): QueuedEvent[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveQueue(queue: QueuedEvent[]): void {
  if (typeof window === "undefined") return;
  try {
    if (queue.length === 0) {
      window.localStorage.removeItem(QUEUE_STORAGE_KEY);
    } else {
      window.localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function computeFrameMetrics(
  ctx: CanvasRenderingContext2D,
  prevLuma: Uint8Array | null
): { isDarkFrame: boolean; motionScore: number | null; luma: Uint8Array } {
  const imageData = ctx.getImageData(0, 0, SNAPSHOT_WIDTH, SNAPSHOT_HEIGHT).data;
  const pixelCount = SNAPSHOT_WIDTH * SNAPSHOT_HEIGHT;
  const luma = new Uint8Array(pixelCount);

  let totalLuma = 0;
  let diffSum = 0;

  for (let i = 0, p = 0; i < pixelCount; i += 1, p += 4) {
    const y = Math.round(0.299 * imageData[p] + 0.587 * imageData[p + 1] + 0.114 * imageData[p + 2]);
    luma[i] = y;
    totalLuma += y;
    if (prevLuma) {
      diffSum += Math.abs(y - prevLuma[i]);
    }
  }

  const avgLuma = totalLuma / pixelCount;
  const isDarkFrame = avgLuma < DARK_FRAME_LUMA_THRESHOLD;
  const motionScore = prevLuma
    ? Math.round((diffSum / (pixelCount * 255)) * 1000) / 10
    : null;

  return { isDarkFrame, motionScore, luma };
}

export function capturePlaceholderSnapshot(): string | null {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = SNAPSHOT_WIDTH;
    canvas.height = SNAPSHOT_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#e5e7eb";
    ctx.font = "14px monospace";
    ctx.fillText("Proctored Snapshot", 16, 40);
    ctx.fillText(new Date().toISOString(), 16, 70);

    return canvas.toDataURL("image/jpeg", 0.5);
  } catch {
    return null;
  }
}

export interface IntegrityClient {
  recordPaste: (text: string) => void;
  recordFullscreenExit: () => void;
  retryCamera: () => Promise<boolean>;
  flush: (useKeepalive?: boolean) => Promise<void>;
  stop: () => void;
  clearQueue: () => void;
}

export interface IntegrityClientOptions {
  onCameraStatus?: (status: CameraStatus) => void;
  onNotice?: (message: string) => void;
}

export function createIntegrityClient(
  token: string,
  options: IntegrityClientOptions = {}
): IntegrityClient {
  let queue: QueuedEvent[] = loadQueue();
  let lastFocusState: "integrity_blur" | "integrity_focus" | null = null;
  let lastEventSnapshotAt = 0;
  let watchBusy = false;
  let cameraLostReported = false;
  let flushing = false;
  let stopped = false;

  let mediaStream: MediaStream | null = null;
  let videoEl: HTMLVideoElement | null = null;
  let screenVideoEl: HTMLVideoElement | null = null;
  let prevLuma: Uint8Array | null = null;
  let permissionStatus: PermissionStatus | null = null;

  const initScreenVideo = () => {
    const stream = getActiveScreenStream();
    if (!stream || typeof document === "undefined") return;
    const video = document.createElement("video");
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    void video.play().catch(() => {});
    screenVideoEl = video;
  };
  initScreenVideo();

  const enqueue = (event: QueuedEvent) => {
    if (stopped) return;
    if (event.type === "integrity_blur" || event.type === "integrity_focus") {
      if (event.type === lastFocusState) return;
      lastFocusState = event.type;
    }
    queue.push(event);
    saveQueue(queue);
  };

  const flush = async (useKeepalive = false): Promise<void> => {
    if (flushing || queue.length === 0) return;
    flushing = true;

    const batch = queue.slice(0, MAX_EVENTS_PER_BATCH);
    queue = queue.slice(batch.length);
    saveQueue(queue);

    try {
      const res = await fetch("/api/sessions/events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ events: batch }),
        keepalive: useKeepalive,
      });

      if (!res.ok && res.status >= 500) {
        queue = [...batch, ...queue];
        saveQueue(queue);
      }
    } catch {
      queue = [...batch, ...queue];
      saveQueue(queue);
    } finally {
      flushing = false;
    }
  };

  const releaseStream = () => {
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => {
        t.onended = null;
        t.onmute = null;
        t.stop();
      });
      mediaStream = null;
    }
    if (videoEl) {
      videoEl.srcObject = null;
      videoEl = null;
    }
  };

  const handleCameraLost = (status: "revoked" | "denied", reason: string) => {
    if (stopped) return;
    releaseStream();
    options.onCameraStatus?.(status);
    if (!cameraLostReported) {
      cameraLostReported = true;
      enqueue({
        type: "camera_revoked",
        clientTime: new Date().toISOString(),
        data: { reason },
      });
      void flush(false);
    }
  };

  const attachTrackGuards = (stream: MediaStream) => {
    stream.getVideoTracks().forEach((track) => {
      track.onended = () => handleCameraLost("revoked", "track_ended");
      track.onmute = () => handleCameraLost("revoked", "track_muted");
    });
  };

  const startCamera = async (): Promise<boolean> => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      handleCameraLost("denied", "media_devices_unavailable");
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 } },
      });
      if (stopped) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }
      releaseStream();
      mediaStream = stream;
      attachTrackGuards(stream);

      const video = document.createElement("video");
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      video.width = 640;
      video.height = 480;
      video.onloadedmetadata = () => {
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          video.width = video.videoWidth;
          video.height = video.videoHeight;
        }
      };
      void video.play().catch(() => {});
      videoEl = video;

      cameraLostReported = false;
      options.onCameraStatus?.("live");
      void loadObjectModel();
      return true;
    } catch {
      handleCameraLost("denied", "permission_denied");
      return false;
    }
  };

  options.onCameraStatus?.("initializing");
  void startCamera();

  if (typeof navigator !== "undefined" && navigator.permissions?.query) {
    navigator.permissions
      .query({ name: "camera" as PermissionName })
      .then((status) => {
        if (stopped) return;
        permissionStatus = status;
        status.onchange = () => {
          if (status.state !== "granted") {
            handleCameraLost("revoked", "permission_revoked");
          }
        };
      })
      .catch(() => {
        // Permissions API may not support camera query on all browsers
      });
  }

  const captureSnapshot = async (
    trigger: "heartbeat" | "tab_switch" | "alert" = "heartbeat",
    onlyIfSuspicious = false
  ): Promise<QueuedEvent | null> => {
    if (typeof document === "undefined") return null;

    if (videoEl && videoEl.readyState >= 2) {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = SNAPSHOT_WIDTH;
        canvas.height = SNAPSHOT_HEIGHT;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(videoEl, 0, 0, SNAPSHOT_WIDTH, SNAPSHOT_HEIGHT);
          const { isDarkFrame, motionScore, luma } = computeFrameMetrics(ctx, prevLuma);
          prevLuma = luma;

          // Full-resolution offscreen canvas for accurate face & object detection
          // (avoids detached <video> 0x0 tensor issues with TensorFlow.js)
          const detectCanvas = document.createElement("canvas");
          detectCanvas.width = videoEl.videoWidth || 640;
          detectCanvas.height = videoEl.videoHeight || 480;
          const detectCtx = detectCanvas.getContext("2d");
          if (detectCtx) {
            detectCtx.drawImage(videoEl, 0, 0, detectCanvas.width, detectCanvas.height);
          }
          const detectionSource = detectCtx ? detectCanvas : canvas;

          let faceFields: Record<string, unknown> = {};
          const detection = await detectFacesFromSource(detectionSource);
          if (detection) {
            faceFields = { faceCount: detection.faceCount };
            const refDescriptor = loadStoredReferenceDescriptor();
            if (detection.faceCount === 1 && detection.descriptor && refDescriptor) {
              const comparison = compareFaceDescriptor(refDescriptor, detection.descriptor);
              faceFields.faceMatch = comparison.faceMatch;
              faceFields.faceDistance = comparison.faceDistance;
            }
          }

          const detectedObjects = await detectProhibitedObjects(detectionSource);

          const suspiciousReasons: string[] = [];
          if (trigger === "tab_switch") suspiciousReasons.push("tab_switch");
          if (isDarkFrame) suspiciousReasons.push("dark_frame");
          if (faceFields.faceCount === 0) suspiciousReasons.push("no_face");
          if (typeof faceFields.faceCount === "number" && faceFields.faceCount > 1) {
            suspiciousReasons.push("multiple_faces");
          }
          if (faceFields.faceMatch === false) suspiciousReasons.push("face_mismatch");
          if (detectedObjects.length > 0) suspiciousReasons.push("prohibited_object");
          const suspicious = suspiciousReasons.length > 0;

          if (onlyIfSuspicious && !suspicious) {
            return null;
          }

          ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
          ctx.fillRect(0, SNAPSHOT_HEIGHT - 24, SNAPSHOT_WIDTH, 24);
          ctx.fillStyle = suspicious ? "#fca5a5" : "#ffffff";
          ctx.font = "11px monospace";
          ctx.fillText(
            `${suspicious ? "SUSPICIOUS " : ""}${new Date().toISOString()}`,
            8,
            SNAPSHOT_HEIGHT - 8
          );

          const dataUrl = canvas.toDataURL("image/jpeg", 0.5);
          return {
            type: "snapshot",
            clientTime: new Date().toISOString(),
            data: {
              dataUrl,
              source: "webcam",
              trigger,
              isDarkFrame,
              ...(motionScore !== null ? { motionScore } : {}),
              ...faceFields,
              ...(detectedObjects.length > 0 ? { detectedObjects } : {}),
              ...(suspicious ? { suspicious: true, suspiciousReasons } : {}),
            },
          };
        }
      } catch {
        // Fall through to placeholder snapshot
      }
    }

    const fallbackUrl = capturePlaceholderSnapshot();
    if (!fallbackUrl) return null;
    return {
      type: "snapshot",
      clientTime: new Date().toISOString(),
      data: {
        dataUrl: fallbackUrl,
        source: "placeholder",
        trigger,
        ...(trigger === "tab_switch"
          ? { suspicious: true, suspiciousReasons: ["tab_switch"] }
          : {}),
      },
    };
  };

  const triggerEventSnapshot = (trigger: "tab_switch") => {
    const now = Date.now();
    if (now - lastEventSnapshotAt < EVENT_SNAPSHOT_COOLDOWN_MS) return;
    lastEventSnapshotAt = now;
    void captureSnapshot(trigger).then((snap) => {
      if (snap) enqueue(snap);
    });
  };

  const onVisibilityChange = () => {
    const nextType = document.hidden ? "integrity_blur" : "integrity_focus";
    const wasBlur = lastFocusState === "integrity_blur";
    enqueue({
      type: nextType,
      clientTime: new Date().toISOString(),
      data: { source: "visibilitychange" },
    });
    if (nextType === "integrity_blur" && !wasBlur) {
      options.onNotice?.("Tab switch detected — logged for review.");
      triggerEventSnapshot("tab_switch");
    }
  };

  const onWindowBlur = () => {
    const wasBlur = lastFocusState === "integrity_blur";
    enqueue({
      type: "integrity_blur",
      clientTime: new Date().toISOString(),
      data: { source: "blur" },
    });
    if (!wasBlur) {
      options.onNotice?.("Window focus lost — logged for review.");
      triggerEventSnapshot("tab_switch");
    }
  };

  const onWindowFocus = () => {
    enqueue({
      type: "integrity_focus",
      clientTime: new Date().toISOString(),
      data: { source: "focus" },
    });
  };

  const onPageHide = () => {
    void flush(true);
  };

  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("blur", onWindowBlur);
  window.addEventListener("focus", onWindowFocus);
  window.addEventListener("pagehide", onPageHide);

  const flushTimer = window.setInterval(() => {
    void flush(false);
  }, FLUSH_INTERVAL_MS);

  const captureScreenSnapshot = (): QueuedEvent | null => {
    if (!screenVideoEl || screenVideoEl.readyState < 2 || typeof document === "undefined") {
      return null;
    }
    try {
      const canvas = document.createElement("canvas");
      canvas.width = SNAPSHOT_WIDTH;
      canvas.height = SNAPSHOT_HEIGHT;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;

      ctx.drawImage(screenVideoEl, 0, 0, SNAPSHOT_WIDTH, SNAPSHOT_HEIGHT);
      ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
      ctx.fillRect(0, SNAPSHOT_HEIGHT - 24, SNAPSHOT_WIDTH, 24);
      ctx.fillStyle = "#ffffff";
      ctx.font = "11px monospace";
      ctx.fillText(`SCREEN ${new Date().toISOString()}`, 8, SNAPSHOT_HEIGHT - 8);

      return {
        type: "snapshot",
        clientTime: new Date().toISOString(),
        data: {
          dataUrl: canvas.toDataURL("image/jpeg", 0.45),
          source: "screen",
        },
      };
    } catch {
      return null;
    }
  };

  const snapshotTimer = window.setInterval(() => {
    void captureSnapshot("heartbeat").then((snap) => {
      if (snap) enqueue(snap);
    });
    const screenSnap = captureScreenSnapshot();
    if (screenSnap) enqueue(screenSnap);
  }, SNAPSHOT_INTERVAL_MS);

  // Fast background watcher (every 4s): captures & flushes IMMEDIATELY when
  // suspicious activity is detected (subject to 10s cooldown). Normal frames are skipped.
  const watchTimer = window.setInterval(() => {
    if (stopped || watchBusy || !videoEl || videoEl.readyState < 2) return;
    if (Date.now() - lastEventSnapshotAt < EVENT_SNAPSHOT_COOLDOWN_MS) return;
    watchBusy = true;
    void captureSnapshot("alert", true)
      .then((snap) => {
        if (!snap) return;
        lastEventSnapshotAt = Date.now();
        enqueue(snap);
        const reasons = Array.isArray(snap.data.suspiciousReasons)
          ? (snap.data.suspiciousReasons as string[]).join(", ").replaceAll("_", " ")
          : "suspicious activity";
        options.onNotice?.(`Alert captured (${reasons}) — logged for review.`);
        void flush(false);
      })
      .finally(() => {
        watchBusy = false;
      });
  }, FAST_WATCH_INTERVAL_MS);

  return {
    recordPaste(text: string) {
      if (!text || text.length === 0) return;
      enqueue({
        type: "clipboard_paste",
        clientTime: new Date().toISOString(),
        data: { charCount: text.length },
      });
      if (text.length > PASTE_CHAR_FLAG_THRESHOLD) {
        options.onNotice?.(`Large paste detected (${text.length} chars) — logged for review.`);
      }
    },
    recordFullscreenExit() {
      enqueue({
        type: "fullscreen_exit",
        clientTime: new Date().toISOString(),
        data: { source: "fullscreenchange" },
      });
      options.onNotice?.("Fullscreen exit detected — logged for review.");
      void flush(false);
    },
    retryCamera: startCamera,
    flush,
    clearQueue() {
      queue = [];
      saveQueue(queue);
    },
    stop() {
      stopped = true;
      window.clearInterval(flushTimer);
      window.clearInterval(snapshotTimer);
      window.clearInterval(watchTimer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("focus", onWindowFocus);
      window.removeEventListener("pagehide", onPageHide);
      if (permissionStatus) {
        permissionStatus.onchange = null;
        permissionStatus = null;
      }
      if (screenVideoEl) {
        screenVideoEl.srcObject = null;
        screenVideoEl = null;
      }
      stopActiveScreenStream();
      releaseStream();
    },
  };
}
