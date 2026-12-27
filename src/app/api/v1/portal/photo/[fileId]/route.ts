import { NextResponse } from "next/server";
import { portalRoute } from "@/server/api/portal-route";
import { readPhoto } from "@/server/services/portal-photo";

/** Only the member's own picture. A new picture gets a new address, so this one may stay in that member's browser for a day. */
export const GET = portalRoute({ write: false }, async ({ session, params }) => {
  const bytes = await readPhoto(session, params.fileId);
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(bytes.length),
      "Content-Disposition": "inline",
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
