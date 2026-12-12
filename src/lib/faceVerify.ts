export const FACE_MATCH_THRESHOLD = 0.6;
export const FACE_REF_STORAGE_KEY = "assessment_face_ref";
const MODEL_URL = "/models";

type FaceApiModule = typeof import("@vladmandic/face-api");

let faceApiPromise: Promise<FaceApiModule | null> | null = null;
let modelsLoadedPromise: Promise<boolean> | null = null;

async function getFaceApi(): Promise<FaceApiModule | null> {
  if (typeof window === "undefined") return null;
  if (!faceApiPromise) {
    faceApiPromise = import("@vladmandic/face-api").catch(() => null);
  }
  return faceApiPromise;
}

/**
 * Loads lightweight face detection & recognition models from public/models.
 * Returns false gracefully if models are missing or fail to load.
 */
export async function loadFaceModels(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (!modelsLoadedPromise) {
    modelsLoadedPromise = (async () => {
      const faceapi = await getFaceApi();
      if (!faceapi) return false;
      try {
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
          faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODEL_URL),
          faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
        ]);
        return true;
      } catch {
        modelsLoadedPromise = null;
        return false;
      }
    })();
  }
  return modelsLoadedPromise;
}

export interface FaceDetectionResult {
  faceCount: number;
  descriptor: number[] | null;
}

/**
 * Detects faces in a video or canvas element and returns count + descriptor
 * when exactly one face is detected. Returns null if models are unavailable.
 */
export async function detectFacesFromSource(
  source: HTMLVideoElement | HTMLCanvasElement
): Promise<FaceDetectionResult | null> {
  const ready = await loadFaceModels();
  if (!ready) return null;

  const faceapi = await getFaceApi();
  if (!faceapi) return null;

  try {
    const detections = await faceapi
      .detectAllFaces(source, new faceapi.TinyFaceDetectorOptions())
      .withFaceLandmarks(true)
      .withFaceDescriptors();

    if (detections.length === 1) {
      return {
        faceCount: 1,
        descriptor: Array.from(detections[0].descriptor),
      };
    }

    return {
      faceCount: detections.length,
      descriptor: null,
    };
  } catch {
    return null;
  }
}

/**
 * Computes Euclidean distance between two face descriptors and compares against threshold.
 */
export function compareFaceDescriptor(
  reference: number[],
  current: number[],
  threshold: number = FACE_MATCH_THRESHOLD
): { faceMatch: boolean; faceDistance: number } {
  const len = Math.min(reference.length, current.length);
  let sumSq = 0;
  for (let i = 0; i < len; i += 1) {
    const diff = reference[i] - current[i];
    sumSq += diff * diff;
  }
  const distance = Math.sqrt(sumSq);
  return {
    faceMatch: distance <= threshold,
    faceDistance: Math.round(distance * 1000) / 1000,
  };
}

export function saveStoredReferenceDescriptor(descriptor: number[]): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(FACE_REF_STORAGE_KEY, JSON.stringify(descriptor));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadStoredReferenceDescriptor(): number[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(FACE_REF_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as number[]) : null;
  } catch {
    return null;
  }
}
