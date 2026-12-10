'use client';

import { useEffect, useRef, useState } from 'react';
import { CameraOff, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

// Minimal typing for the Barcode Detection API (Chrome on Android, Safari 17+
// with the flag, Edge). Not in TypeScript's DOM lib yet.
type DetectedBarcode = { rawValue: string };
type BarcodeDetectorLike = { detect(source: HTMLVideoElement): Promise<DetectedBarcode[]> };
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

function getDetectorCtor(): BarcodeDetectorCtor | null {
  if (typeof window === 'undefined') return null;
  const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  return ctor ?? null;
}

export function cameraScanSupported(): boolean {
  return (
    getDetectorCtor() !== null &&
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices &&
    typeof navigator.mediaDevices.getUserMedia === 'function'
  );
}

const REPEAT_MS = 3000;

/**
 * Full-width camera view that reports each QR code it reads. The same code is
 * reported at most once every 3 seconds so a ticket held in front of the
 * camera doesn't fire again and again.
 */
export function Scanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onCodeRef = useRef(onCode);
  const [error, setError] = useState('');

  useEffect(() => {
    onCodeRef.current = onCode;
  }, [onCode]);

  useEffect(() => {
    const Ctor = getDetectorCtor();
    if (!Ctor) return;
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const last = { code: '', at: 0 };
    let detector: BarcodeDetectorLike;
    try {
      detector = new Ctor({ formats: ['qr_code'] });
    } catch {
      queueMicrotask(() => setError("This browser can't read QR codes. Type the ticket code instead."));
      return;
    }

    const tick = async () => {
      if (stopped) return;
      const video = videoRef.current;
      if (video && video.readyState >= 2) {
        try {
          const found = await detector.detect(video);
          const raw = found[0]?.rawValue?.trim();
          const now = Date.now();
          if (raw && (raw !== last.code || now - last.at > REPEAT_MS)) {
            last.code = raw;
            last.at = now;
            if ('vibrate' in navigator) navigator.vibrate?.(60);
            onCodeRef.current(raw);
          }
        } catch {
          // A frame that can't be read is normal; try the next one.
        }
      }
      if (!stopped) timer = setTimeout(tick, 200);
    };

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then(async (s) => {
        if (stopped) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = s;
        await video.play().catch(() => undefined);
        tick();
      })
      .catch(() => {
        if (!stopped) setError('Camera permission was denied or no camera was found. Type the ticket code instead.');
      });

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-border bg-black">
      {error ? (
        <div className="flex aspect-[4/3] flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground">
          <CameraOff className="h-8 w-8" />
          {error}
        </div>
      ) : (
        <>
          <video ref={videoRef} playsInline muted className="aspect-[4/3] w-full object-cover" />
          <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-1/2 aspect-square rounded-2xl border-4 border-primary/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
          </div>
          <p className="absolute inset-x-0 bottom-3 text-center text-xs font-medium text-white/90">
            Point at the QR code on the ticket
          </p>
        </>
      )}
      <Button
        type="button"
        size="icon"
        variant="secondary"
        onClick={onClose}
        aria-label="Close camera"
        className="absolute right-3 top-3"
      >
        <X />
      </Button>
    </div>
  );
}
