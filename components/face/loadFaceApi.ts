"use client";

/* Minimal typing for the parts of @vladmandic/face-api we use. */
type Pt = { x: number; y: number };
export type FaceApi = {
  tf: { setBackend(b: string): Promise<boolean>; ready(): Promise<void>; getBackend(): string };
  nets: Record<"tinyFaceDetector" | "faceLandmark68Net" | "faceRecognitionNet", { loadFromUri(u: string): Promise<void>; isLoaded: boolean }>;
  TinyFaceDetectorOptions: new (o: { inputSize?: number; scoreThreshold?: number }) => unknown;
  detectSingleFace(input: HTMLVideoElement | HTMLCanvasElement, opts: unknown): {
    withFaceLandmarks(): Promise<LandmarkResult | undefined> & {
      withFaceDescriptor(): Promise<(LandmarkResult & { descriptor: Float32Array }) | undefined>;
    };
  };
};
export type LandmarkResult = {
  detection: { score: number; box: { x: number; y: number; width: number; height: number } };
  landmarks: { getLeftEye(): Pt[]; getRightEye(): Pt[]; positions: Pt[] };
};

declare global {
  interface Window {
    faceapi?: FaceApi;
  }
}

let loading: Promise<FaceApi> | null = null;

/**
 * Loads the face-api browser bundle from /vendor and the three small models from /models.
 * Everything runs on-device; only the 128-number face descriptor is sent to the server.
 */
export function loadFaceApi(): Promise<FaceApi> {
  if (loading) return loading;
  loading = new Promise<FaceApi>((resolve, reject) => {
    if (window.faceapi) return resolve(window.faceapi);
    const timer = setTimeout(() => reject(new Error("Face engine took too long to load")), 45_000);
    window.addEventListener(
      "faceapi:ready",
      () => {
        clearTimeout(timer);
        window.faceapi ? resolve(window.faceapi) : reject(new Error("Face engine failed to load"));
      },
      { once: true },
    );
    const s = document.createElement("script");
    s.type = "module";
    s.textContent =
      "import * as f from '/vendor/face-api.esm.js'; window.faceapi = f; window.dispatchEvent(new Event('faceapi:ready'));";
    document.head.appendChild(s);
  })
    .then(async (faceapi) => {
      try {
        await faceapi.tf.setBackend("webgl");
      } catch {
        await faceapi.tf.setBackend("cpu");
      }
      await faceapi.tf.ready();
      await Promise.all([
        faceapi.nets.tinyFaceDetector.isLoaded || faceapi.nets.tinyFaceDetector.loadFromUri("/models"),
        faceapi.nets.faceLandmark68Net.isLoaded || faceapi.nets.faceLandmark68Net.loadFromUri("/models"),
        faceapi.nets.faceRecognitionNet.isLoaded || faceapi.nets.faceRecognitionNet.loadFromUri("/models"),
      ]);
      return faceapi;
    })
    .catch((e) => {
      loading = null;
      throw e;
    });
  return loading;
}

export function eyeAspectRatio(eye: Pt[]) {
  const d = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  return (d(eye[1], eye[5]) + d(eye[2], eye[4])) / (2 * d(eye[0], eye[3]) || 1);
}
