import type { ObjectDetection } from "@tensorflow-models/coco-ssd";

const PROHIBITED_CLASSES = new Set(["cell phone", "laptop", "book", "remote"]);
const MIN_CONFIDENCE = 0.35;

let modelPromise: Promise<ObjectDetection | null> | null = null;

export async function loadObjectModel(): Promise<ObjectDetection | null> {
  if (typeof window === "undefined") return null;
  if (!modelPromise) {
    modelPromise = (async () => {
      try {
        const tf = await import("@tensorflow/tfjs");
        await tf.ready();
        const cocoSsd = await import("@tensorflow-models/coco-ssd");
        return await cocoSsd.load({ base: "lite_mobilenet_v2" });
      } catch {
        modelPromise = null;
        return null;
      }
    })();
  }
  return modelPromise;
}

/**
 * Detects prohibited objects (cell phone, laptop, book, remote) in a video or canvas frame.
 * Returns a deduplicated list of class names, or [] if none detected or model unavailable.
 */
export async function detectProhibitedObjects(
  source: HTMLVideoElement | HTMLCanvasElement
): Promise<string[]> {
  const model = await loadObjectModel();
  if (!model) return [];

  try {
    const predictions = await model.detect(source);
    const found = new Set<string>();
    for (const pred of predictions) {
      if (PROHIBITED_CLASSES.has(pred.class) && pred.score >= MIN_CONFIDENCE) {
        found.add(pred.class);
      }
    }
    return Array.from(found);
  } catch {
    return [];
  }
}
