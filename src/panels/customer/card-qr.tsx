import "server-only";
import { create } from "qrcode";

/** Empty modules around the code. A scanner needs at least four. */
const QUIET = 4;

/** The card's QR code as one drawing, made on the server, so the phone gets no QR library and the picture stays sharp at any size. */
export function CardQr({ code, label }: { code: string; label: string }) {
  const { modules } = create(code, { errorCorrectionLevel: "M" });
  const side = modules.size + QUIET * 2;
  let path = "";
  for (let row = 0; row < modules.size; row++) {
    for (let from = 0; from < modules.size; from++) {
      // One bar for each run of dark modules, which leaves no thin light lines between them.
      let to = from;
      while (to < modules.size && modules.get(row, to)) to++;
      if (to > from) path += `M${from + QUIET} ${row + QUIET}h${to - from}v1h${from - to}z`;
      from = to;
    }
  }
  return (
    <svg viewBox={`0 0 ${side} ${side}`} role="img" aria-label={label} shapeRendering="crispEdges" className="member-qr__code">
      {/* Black on white in every theme: a scanner reads nothing else as well. */}
      <path d={`M0 0h${side}v${side}H0z`} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
