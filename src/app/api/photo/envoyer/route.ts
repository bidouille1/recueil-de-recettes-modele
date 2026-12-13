import { NextResponse } from "next/server";
import { isAdmin } from "~/server/auth";
import { uploadObject } from "~/server/storage";

export const runtime = "nodejs";

/** Reçoit une photo et la range sur R2. Passer par le serveur évite d'avoir à régler le CORS du bucket. */
export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });
  const form = await req.formData();
  const photo = form.get("photo");
  const kind = form.get("kind") === "source" ? "source" : "illustration";
  if (!(photo instanceof File) || !/^image\/(?:jpeg|png|webp)$/.test(photo.type)) {
    return NextResponse.json({ error: "Photo JPG, PNG ou WebP attendue." }, { status: 400 });
  }
  const key = `recettes/${kind}/${crypto.randomUUID()}`;
  await uploadObject(key, Buffer.from(await photo.arrayBuffer()), photo.type);
  return NextResponse.json({ key });
}
