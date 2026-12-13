import { NextResponse } from "next/server";
import { isAdmin } from "~/server/auth";
import { importerRecette } from "~/server/import";
import { OWNER_USER_ID } from "~/server/owner";

// Vision + Whisper + Groq can take well over the 10s default — Node runtime
// required (the R2 S3 client and the OpenAI SDK are not Edge-compatible).
export const runtime = "nodejs";
export const maxDuration = 60;

const URL_RE = /https?:\/\/\S+/;

/**
 * Single import entry point — used by the Android Web Share Target (manifest
 * `share_target`) AND the manual import form. Both POST multipart/form-data
 * with the same field names (title, text, url, photo, audio).
 *
 * Entirely wrapped in try/catch: an unhandled exception here would surface as
 * Next.js's bare default error page (looks blank to the user) instead of a
 * helpful message on /recettes/nouvelle.
 */
export async function POST(req: Request) {
  try {
    if (!(await isAdmin())) {
      const signinUrl = new URL("/admin/signin?callbackUrl=/recettes/nouvelle", req.url);
      return NextResponse.redirect(signinUrl, 303);
    }
    const userId = OWNER_USER_ID;

    const form = await req.formData();
    const titre = (form.get("title") as string | null) ?? null;
    const texte = (form.get("text") as string | null) ?? null;
    let url = (form.get("url") as string | null) ?? null;

    // Beaucoup d'apps Android (Instagram, TikTok...) ne remplissent jamais le
    // paramètre `url` du Web Share Target — elles mettent le lien directement
    // dans le texte partagé. On le récupère de là si besoin.
    if (!url) {
      const match = URL_RE.exec(texte ?? titre ?? "");
      if (match) url = match[0];
    }

    // Le champ "photos" du manifest accepte image/*, video/* ET audio/* (un
    // Reel/TikTok partagé arrive souvent comme fichier vidéo, pas comme
    // simple lien) — on route selon le type réel reçu plutôt que de
    // supposer une image.
    const sharedFile = form.get("photos") ?? form.get("photo") ?? form.get("audio");
    let photo: { buffer: Buffer; contentType: string; filename: string } | null = null;
    let audio: { buffer: Buffer; filename: string } | null = null;
    if (sharedFile instanceof File && sharedFile.size > 0) {
      const buffer = Buffer.from(await sharedFile.arrayBuffer());
      if (sharedFile.type.startsWith("video/") || sharedFile.type.startsWith("audio/")) {
        audio = { buffer, filename: sharedFile.name || "media" };
      } else {
        photo = { buffer, contentType: sharedFile.type || "image/jpeg", filename: sharedFile.name || "photo.jpg" };
      }
    }

    const { recette, dejaPresente } = await importerRecette({ userId, titre, texte, url, photo, audio });
    return NextResponse.redirect(new URL(`/recettes/${recette.id}${dejaPresente ? "?deja=1" : ""}`, req.url), 303);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Erreur lors de l'import.";
    const errorUrl = new URL("/recettes/nouvelle", req.url);
    errorUrl.searchParams.set("erreur", message);
    return NextResponse.redirect(errorUrl, 303);
  }
}
