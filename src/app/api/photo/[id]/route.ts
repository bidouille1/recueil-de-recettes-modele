import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { isAdmin } from "~/server/auth";
import { db } from "~/server/db";
import { recettes } from "~/server/db/schema";
import { getSignedDownloadUrl } from "~/server/storage";
import { OWNER_USER_ID } from "~/server/owner";

/**
 * Streams a recette's illustration photo from R2 (via a short-lived signed URL).
 * Next/Image optimizes by fetching `src` server-side — a redirect response
 * wouldn't be followed correctly, so we proxy the bytes instead.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return new NextResponse("Unauthorized", { status: 401 });

  const { id } = await params;

  const recette = await db.query.recettes.findFirst({
    where: and(eq(recettes.id, id), eq(recettes.userId, OWNER_USER_ID)),
  });
  if (!recette?.photoIllustrationUrl) return new NextResponse("Not found", { status: 404 });

  const signedUrl = await getSignedDownloadUrl(recette.photoIllustrationUrl);
  const upstream = await fetch(signedUrl);
  if (!upstream.ok) return new NextResponse("Not found", { status: 404 });

  const headers: Record<string, string> = {
    "Content-Type": upstream.headers.get("Content-Type") ?? "image/jpeg",
    "Cache-Control": "private, max-age=300",
  };
  const contentLength = upstream.headers.get("Content-Length");
  if (contentLength) headers["Content-Length"] = contentLength;

  return new NextResponse(upstream.body, { headers });
}
