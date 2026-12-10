import { useMemo } from 'react';
import { encodeQr, qrSvgPath } from '@/lib/qr';

/** A crisp, dependency-free QR code. Dark modules on a white quiet zone. */
export function QrCode({ value, size = 240, label }: { value: string; size?: number; label?: string }) {
  const qr = useMemo(() => {
    const code = encodeQr(value);
    return { path: qrSvgPath(code, 4), extent: code.size + 8 };
  }, [value]);
  return (
    <svg
      role="img"
      aria-label={label ?? `QR code for ${value}`}
      width={size}
      height={size}
      viewBox={`0 0 ${qr.extent} ${qr.extent}`}
      shapeRendering="crispEdges"
      className="rounded-xl"
    >
      <rect width={qr.extent} height={qr.extent} fill="#ffffff" />
      <path d={qr.path} fill="#111111" />
    </svg>
  );
}
