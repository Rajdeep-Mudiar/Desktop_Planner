import React, { useMemo } from 'react';
import qrcode from 'qrcode-generator';

/**
 * Pure offline SVG QR code renderer (no external network requests).
 */
export function QrCodeSvg({
  value,
  size = 168,
  fgColor = '#231D36',
  bgColor = '#FFFFFF',
  className = '',
}: {
  value: string;
  size?: number;
  fgColor?: string;
  bgColor?: string;
  className?: string;
}) {
  const path = useMemo(() => {
    try {
      const qr = qrcode(0, 'M');
      qr.addData(value);
      qr.make();
      const count = qr.getModuleCount();
      const d: string[] = [];
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            d.push(`M${c},${r}h1v1h-1z`);
          }
        }
      }
      return { count, d: d.join('') };
    } catch {
      return null;
    }
  }, [value]);

  if (!path) return null;
  const pad = 2;
  const vb = path.count + pad * 2;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`-${pad} -${pad} ${vb} ${vb}`}
      role="img"
      aria-label="Sync pairing QR code"
      className={`rounded-[16px] ${className}`}
      style={{ backgroundColor: bgColor }}
    >
      <rect x={-pad} y={-pad} width={vb} height={vb} fill={bgColor} />
      <path d={path.d} fill={fgColor} />
    </svg>
  );
}
