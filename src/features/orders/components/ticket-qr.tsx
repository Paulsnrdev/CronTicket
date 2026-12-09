import { QR_QUIET_ZONE, qrPath } from "@/lib/qr";

// Always black on white, whatever the theme: scanners read dark-on-light codes most reliably.
export function TicketQr({ token, label }: { token: string; label: string }) {
  const { size, path } = qrPath(token);
  const box = size + QR_QUIET_ZONE * 2;
  return (
    <svg
      viewBox={`${-QR_QUIET_ZONE} ${-QR_QUIET_ZONE} ${box} ${box}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className="size-full rounded-md"
    >
      <rect x={-QR_QUIET_ZONE} y={-QR_QUIET_ZONE} width={box} height={box} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
