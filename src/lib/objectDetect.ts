import type { ObjectDetection } from "@tensorflow-models/coco-ssd";

const PROHIBITED_CLASSES = new Set(["cell phone", "laptop", "book", "remote"]);
const MIN_CONFIDENCE = 0.25;

let modelPromise: Promise<ObjectDetection | null> | null = null;

export async function loadObjectModel(): Promise<ObjectDetection | null> {
  if (typeof window === "undefined") return null;
  if (!modelPromise) {
    modelPromise = (async () => {
      try {
        const tf = await import("@tensorflow/tfjs");
        try {
          await tf.setBackend("webgl");
        } catch {
          await tf.setBackend("cpu");
        }
        await tf.ready();
        const cocoSsd = await import("@tensorflow-models/coco-ssd");
        return await cocoSsd.load({ base: "lite_mobilenet_v2" });
      } catch (err) {
        console.warn("[objectDetect] Failed to load coco-ssd model:", err);
        modelPromise = null;
        return null;
      }
    })();
  }
  return modelPromise;
}

/**
 * Detects prohibited objects (cell phone, laptop, book, remote) in a canvas frame.
 * Passes MIN_CONFIDENCE directly as coco-ssd's 3rd argument (default is 0.5).
 */
export async function detectProhibitedObjects(
  source: HTMLCanvasElement
): Promise<string[]> {
  if (source.width === 0 || source.height === 0) return [];
  const model = await loadObjectModel();
  if (!model) return [];

  try {
    const predictions = await model.detect(source, 20, MIN_CONFIDENCE);
    const found = new Set<string>();
    for (const pred of predictions) {
      if (PROHIBITED_CLASSES.has(pred.class)) {
        found.add(pred.class);
      }
    }
    return Array.from(found);
  } catch (err) {
    console.warn("[objectDetect] Detection failed:", err);
    return [];
  }
}
