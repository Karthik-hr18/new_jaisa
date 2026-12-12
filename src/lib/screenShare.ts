let activeScreenStream: MediaStream | null = null;

/**
 * Holds the live screen-share MediaStream across client-side route navigation
 * (/consent -> /assessment) so the candidate is only prompted once.
 */
export function setActiveScreenStream(stream: MediaStream | null): void {
  activeScreenStream = stream;
}

export function getActiveScreenStream(): MediaStream | null {
  if (!activeScreenStream) return null;
  const hasLiveTrack = activeScreenStream
    .getVideoTracks()
    .some((t) => t.readyState === "live");
  if (!hasLiveTrack) {
    activeScreenStream = null;
    return null;
  }
  return activeScreenStream;
}

export function stopActiveScreenStream(): void {
  if (activeScreenStream) {
    activeScreenStream.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    activeScreenStream = null;
  }
}
