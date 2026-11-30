"use client";
import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Icon } from "./Icon";

/**
 * Camera QR reader (works on any browser via jsQR). Also accepts USB/handheld scanners,
 * which "type" the code followed by Enter into the input below.
 */
export function QrScanner({ paused = false, onCode }: { paused?: boolean; onCode: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const [manual, setManual] = useState("");
  const pausedRef = useRef(paused);
  const cbRef = useRef(onCode);
  const lastRef = useRef({ code: "", at: 0 });
  pausedRef.current = paused;
  cbRef.current = onCode;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch {
        setError("Camera not available — use a handheld scanner or type the code below.");
        return;
      }
      if (stopped) return stream.getTracks().forEach((t) => t.stop());
      const v = videoRef.current!;
      v.srcObject = stream;
      await v.play().catch(() => {});
      tick();
    }

    function tick() {
      if (stopped) return;
      const v = videoRef.current;
      if (!pausedRef.current && v && v.readyState >= 2 && v.videoWidth) {
        const scale = Math.min(1, 720 / v.videoWidth);
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
        if (code?.data) {
          const now = Date.now();
          // de-bounce the same code for 4 s
          if (code.data !== lastRef.current.code || now - lastRef.current.at > 4000) {
            lastRef.current = { code: code.data, at: now };
            cbRef.current(code.data);
          }
        }
      }
      timer = setTimeout(tick, 160);
    }
    start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="grid gap-4">
      <div className="cam-wrap">
        <video ref={videoRef} playsInline muted />
        {!error && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className="relative aspect-square w-[52%] rounded-2xl border-4 border-sky/90 shadow-[0_0_0_9999px_rgba(11,52,116,0.42)]">
              <div className="scanline rounded-2xl" />
            </div>
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0B3474ee] to-transparent px-5 pb-4 pt-10 text-center">
          <div className="font-[family-name:var(--font-display)] text-[20px] font-bold text-white">
            {error ? "Camera not available" : "Hold your QR pass up to the camera"}
          </div>
          <div className="hindi text-white/80">{error ? "कैमरा उपलब्ध नहीं है" : "अपना QR पास कैमरे के सामने रखें"}</div>
        </div>
      </div>
      {error && <div className="notice notice-warn">{error}</div>}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (manual.trim()) onCode(manual.trim());
          setManual("");
        }}
      >
        <input
          className="input"
          placeholder="Scanner input or pass code"
          value={manual}
          onChange={(e) => setManual(e.target.value)}
          aria-label="Pass code"
          autoComplete="off"
        />
        <button className="btn btn-ghost" type="submit">
          <Icon name="right" size={18} /> Go
        </button>
      </form>
    </div>
  );
}
