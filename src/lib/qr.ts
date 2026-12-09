import QRCode from "qrcode";

// A QR code as one SVG path in module units (one unit per square), so the web page and the PDF draw
// the same shape with their own <path>. Medium error correction survives a cracked phone screen.
export function qrPath(text: string): { size: number; path: string } {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  let path = "";
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col)) path += `M${col} ${row}h1v1h-1z`;
    }
  }
  return { size: modules.size, path };
}

// Scanners need a light border (the quiet zone) around the code.
export const QR_QUIET_ZONE = 2;
