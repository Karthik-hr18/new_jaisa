import { FLUSH_INTERVAL_MS, MAX_EVENTS_PER_BATCH, SNAPSHOT_INTERVAL_MS } from "./constants";

export interface QueuedEvent {
  type: "integrity_blur" | "integrity_focus" | "clipboard_paste" | "snapshot";
  clientTime: string;
  data: Record<string, unknown>;
}

const QUEUE_STORAGE_KEY = "assessment_telemetry_queue";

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

export function capturePlaceholderSnapshot(): string | null {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 180;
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
  flush: (useKeepalive?: boolean) => Promise<void>;
  stop: () => void;
  clearQueue: () => void;
}

export function createIntegrityClient(token: string): IntegrityClient {
  let queue: QueuedEvent[] = loadQueue();
  let lastFocusState: "integrity_blur" | "integrity_focus" | null = null;
  let flushing = false;
  let stopped = false;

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

  const onVisibilityChange = () => {
    enqueue({
      type: document.hidden ? "integrity_blur" : "integrity_focus",
      clientTime: new Date().toISOString(),
      data: { source: "visibilitychange" },
    });
  };

  const onWindowBlur = () => {
    enqueue({
      type: "integrity_blur",
      clientTime: new Date().toISOString(),
      data: { source: "blur" },
    });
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

  const snapshotTimer = window.setInterval(() => {
    const dataUrl = capturePlaceholderSnapshot();
    if (dataUrl) {
      enqueue({
        type: "snapshot",
        clientTime: new Date().toISOString(),
        data: { dataUrl },
      });
    }
  }, SNAPSHOT_INTERVAL_MS);

  return {
    recordPaste(text: string) {
      if (!text || text.length === 0) return;
      enqueue({
        type: "clipboard_paste",
        clientTime: new Date().toISOString(),
        data: { charCount: text.length },
      });
    },
    flush,
    clearQueue() {
      queue = [];
      saveQueue(queue);
    },
    stop() {
      stopped = true;
      window.clearInterval(flushTimer);
      window.clearInterval(snapshotTimer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("focus", onWindowFocus);
      window.removeEventListener("pagehide", onPageHide);
    },
  };
}
