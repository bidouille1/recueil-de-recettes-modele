import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { isAdmin } from "~/server/auth";
import { db } from "~/server/db";
import { recettes } from "~/server/db/schema";
import { genererPdfRecette } from "~/server/pdf";
import { OWNER_USER_ID } from "~/server/owner";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return new NextResponse("Unauthorized", { status: 401 });

  const { id } = await params;

  const recette = await db.query.recettes.findFirst({
    where: and(eq(recettes.id, id), eq(recettes.userId, OWNER_USER_ID)),
  });
  if (!recette) return new NextResponse("Not found", { status: 404 });

  const pdf = await genererPdfRecette(recette);

  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${recette.titre.replace(/[^a-z0-9]+/gi, "-")}.pdf"`,
    },
  });
}
