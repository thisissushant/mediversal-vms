"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { eyeAspectRatio, loadFaceApi, type FaceApi } from "./loadFaceApi";
import { Icon } from "../Icon";

export type FaceResult = { descriptor: number[]; photo: string; liveness: boolean };

type Phase = "loading" | "error" | "searching" | "closer" | "center" | "blink" | "hold" | "done";

const COPY: Record<Phase, [string, string]> = {
  loading: ["Starting camera…", "कैमरा शुरू हो रहा है…"],
  error: ["Camera not available", "कैमरा उपलब्ध नहीं है"],
  searching: ["Look at the camera", "कैमरे की ओर देखें"],
  closer: ["Come a little closer", "थोड़ा पास आएँ"],
  center: ["Keep your face inside the oval", "चेहरा घेरे के अंदर रखें"],
  blink: ["Now blink once", "अब एक बार पलक झपकाएँ"],
  hold: ["Hold still…", "स्थिर रहें…"],
  done: ["Done", "हो गया"],
};

/**
 * Camera + on-device face detection.
 * - enroll: 3 consistent samples averaged into one descriptor, plus a small photo for the guard.
 * - identify: 2 samples, faster, for returning visitors at the gate.
 * Liveness: the visitor must blink (eye-aspect-ratio dip and recovery) while the same face
 * stays in frame — a basic defence against holding up a printed photo.
 */
export function FaceCapture({
  mode,
  requireLiveness = true,
  paused = false,
  onResult,
  onError,
}: {
  mode: "enroll" | "identify";
  requireLiveness?: boolean;
  paused?: boolean;
  onResult: (r: FaceResult) => void;
  onError?: (msg: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [errorMsg, setErrorMsg] = useState("");
  const [progress, setProgress] = useState(0);
  const pausedRef = useRef(paused);
  const lockedRef = useRef(false); // set after a result; released when `paused` goes back to false
  const onResultRef = useRef(onResult);
  pausedRef.current = paused;
  onResultRef.current = onResult;

  // per-attempt state
  const s = useRef({ openEar: 0, closedSeen: false, blinked: false, lastFaceAt: 0, samples: [] as Float32Array[], busy: false });
  const reset = useCallback(() => {
    s.current = { openEar: 0, closedSeen: false, blinked: false, lastFaceAt: 0, samples: [], busy: false };
    setProgress(0);
  }, []);

  useEffect(() => {
    if (!paused) {
      lockedRef.current = false;
      reset();
      setPhase((p) => (p === "done" ? "searching" : p));
    }
  }, [paused, reset]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let faceapi: FaceApi;
    const needed = mode === "enroll" ? 3 : 2;
    const minWidth = mode === "enroll" ? 0.24 : 0.18;

    const fail = (msg: string) => {
      setPhase("error");
      setErrorMsg(msg);
      onError?.(msg);
    };

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("insecure");
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
      } catch (e) {
        const name = (e as Error)?.name || (e as Error)?.message;
        fail(
          name === "NotAllowedError"
            ? "Camera permission was denied. Allow camera access in the browser and reload."
            : name === "insecure"
              ? "Camera needs a secure (https) connection."
              : "No camera found on this device.",
        );
        return;
      }
      if (stopped) return stream.getTracks().forEach((t) => t.stop());
      const v = videoRef.current!;
      v.srcObject = stream;
      await v.play().catch(() => {});
      try {
        faceapi = await loadFaceApi();
      } catch {
        fail("Face engine couldn't load. Check the connection and reload.");
        return;
      }
      if (stopped) return;
      setPhase("searching");
      loop();
    }

    function draw(box: { x: number; y: number; width: number; height: number } | null, color: string) {
      const c = canvasRef.current, v = videoRef.current;
      if (!c || !v || !v.videoWidth) return;
      if (c.width !== v.videoWidth) {
        c.width = v.videoWidth;
        c.height = v.videoHeight;
      }
      const ctx = c.getContext("2d")!;
      ctx.clearRect(0, 0, c.width, c.height);
      // guide oval + dim outside
      const cx = c.width / 2, cy = c.height / 2, rx = c.width * 0.2, ry = c.height * 0.36;
      ctx.save();
      ctx.fillStyle = "rgba(11,52,116,0.38)";
      ctx.beginPath();
      ctx.rect(0, 0, c.width, c.height);
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2, true);
      ctx.fill("evenodd");
      ctx.lineWidth = 4;
      ctx.strokeStyle = color;
      ctx.setLineDash(box ? [] : [10, 10]);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    async function loop() {
      if (stopped) return;
      const st = s.current;
      const v = videoRef.current;
      if (pausedRef.current || lockedRef.current || st.busy || !v || v.readyState < 2) {
        timer = setTimeout(loop, 150);
        return;
      }
      st.busy = true;
      try {
        const opts = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 });
        const res = await faceapi.detectSingleFace(v, opts).withFaceLandmarks();
        const now = performance.now();
        if (!res) {
          if (now - st.lastFaceAt > 1200 && (st.blinked || st.samples.length)) reset(); // face left → start over
          setPhase("searching");
          draw(null, "#68C8E0");
        } else {
          st.lastFaceAt = now;
          const { box } = res.detection;
          const w = box.width / v.videoWidth;
          const cxr = (box.x + box.width / 2) / v.videoWidth - 0.5;
          const cyr = (box.y + box.height / 2) / v.videoHeight - 0.5;
          if (w < minWidth) {
            setPhase("closer");
            draw(box, "#68C8E0");
          } else if (Math.abs(cxr) > 0.16 || Math.abs(cyr) > 0.2) {
            setPhase("center");
            draw(box, "#68C8E0");
          } else {
            const ear = (eyeAspectRatio(res.landmarks.getLeftEye()) + eyeAspectRatio(res.landmarks.getRightEye())) / 2;
            st.openEar = Math.max(ear, st.openEar * 0.985);
            const closed = st.openEar > 0 && ear < st.openEar * 0.72;
            const open = ear > st.openEar * 0.86;
            if (closed) st.closedSeen = true;
            if (st.closedSeen && open) st.blinked = true;

            if (requireLiveness && !st.blinked) {
              setPhase("blink");
              draw(box, "#1DB59D");
            } else if (open) {
              setPhase("hold");
              draw(box, "#1DB59D");
              const full = await faceapi.detectSingleFace(v, opts).withFaceLandmarks().withFaceDescriptor();
              if (full) {
                const prev = st.samples[st.samples.length - 1];
                if (prev && dist(prev, full.descriptor) > 0.38) st.samples = []; // different face → restart
                st.samples.push(full.descriptor);
                setProgress(st.samples.length / needed);
                if (st.samples.length >= needed) {
                  const avg = new Array(128).fill(0);
                  for (const d of st.samples) for (let i = 0; i < 128; i++) avg[i] += d[i] / st.samples.length;
                  const photo = snapshot(v, full.detection.box);
                  setPhase("done");
                  draw(box, "#1DB59D");
                  lockedRef.current = true;
                  onResultRef.current({ descriptor: avg.map((n) => +n.toFixed(6)), photo, liveness: st.blinked });
                }
              }
            }
          }
        }
      } catch (e) {
        console.error(e);
      } finally {
        st.busy = false;
        timer = setTimeout(loop, 90);
      }
    }

    start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [mode, requireLiveness, reset, onError]);

  const [en, hi] = phase === "error" ? [errorMsg || COPY.error[0], COPY.error[1]] : COPY[phase];
  const tone = phase === "done" || phase === "hold" || phase === "blink" ? "text-teal" : phase === "error" ? "text-[#ff9bbd]" : "text-sky";

  return (
    <div className="cam-wrap">
      <video ref={videoRef} className="mirror" playsInline muted />
      <canvas ref={canvasRef} className="overlay mirror" />
      {(phase === "searching" || phase === "loading") && <div className="scanline" />}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0B3474ee] via-[#0B3474aa] to-transparent px-5 pb-4 pt-12 text-center">
        <div className={`flex items-center justify-center gap-2 font-[family-name:var(--font-display)] text-[22px] font-bold text-white`}>
          {phase === "blink" && <Icon name="face" className={tone} />}
          {phase === "error" && <Icon name="alert" className={tone} />}
          {phase === "done" && <Icon name="check" className={tone} />}
          {en}
        </div>
        <div className="hindi text-[16px] text-white/80">{hi}</div>
        {phase === "hold" && (
          <div className="mx-auto mt-3 h-1.5 w-40 overflow-hidden rounded-full bg-white/20">
            <div className="h-full rounded-full bg-teal transition-all duration-300" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        )}
      </div>
    </div>
  );
}

function dist(a: Float32Array, b: Float32Array) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2;
  return Math.sqrt(s);
}

function snapshot(v: HTMLVideoElement, box: { x: number; y: number; width: number; height: number }) {
  const pad = 0.55;
  const w = box.width * (1 + pad * 2);
  const h = w * 1.25;
  const x = Math.max(0, box.x + box.width / 2 - w / 2);
  const y = Math.max(0, box.y + box.height / 2 - h / 2 - box.height * 0.1);
  const c = document.createElement("canvas");
  c.width = 240;
  c.height = 300;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#EAF1F4";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(v, x, y, Math.min(w, v.videoWidth - x), Math.min(h, v.videoHeight - y), 0, 0, 240, 300);
  return c.toDataURL("image/jpeg", 0.82);
}
