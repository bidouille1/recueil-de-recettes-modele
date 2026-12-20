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

    // L'import (lecture, structuration puis relecture par une seconde IA) peut
    // durer près d'une minute. Une redirection n'arrive qu'à la fin : pendant
    // ce temps l'appli partagée reste sur l'écran précédent et on croit que le
    // partage n'a rien fait. On envoie donc tout de suite une page d'attente,
    // puis, une fois l'import fini, un script qui ouvre la fiche (ou l'erreur).
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(encoder.encode(PAGE_ATTENTE));
        let destination: string;
        try {
          const { recette, dejaPresente } = await importerRecette({ userId, titre, texte, url, photo, audio });
          destination = `/recettes/${recette.id}${dejaPresente ? "?deja=1" : ""}`;
        } catch (e) {
          destination = urlErreur(e, req.url);
        }
        controller.enqueue(encoder.encode(versDestination(destination)));
        controller.close();
      },
    });
    return new Response(stream, {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch (e) {
    return NextResponse.redirect(new URL(urlErreur(e, req.url)), 303);
  }
}

function urlErreur(e: unknown, base: string): string {
  const message = e instanceof Error ? e.message : "Erreur lors de l'import.";
  const errorUrl = new URL("/recettes/nouvelle", base);
  errorUrl.searchParams.set("erreur", message);
  return errorUrl.pathname + errorUrl.search;
}

// `replace` plutôt qu'une navigation simple : la page d'attente sort de
// l'historique, le bouton retour ne renvoie donc pas l'import une seconde fois.
function versDestination(destination: string): string {
  const cible = JSON.stringify(destination).replace(/</g, "\\u003c");
  return `<script>location.replace(${cible});</script></body></html>`;
}

const PAGE_ATTENTE = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#EA580C">
<title>Import en cours - Recueil de Recettes</title>
<style>
  body { margin: 0; min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1.25rem; padding: 1rem; font-family: system-ui, sans-serif; color: #1c1917; background: #fff; text-align: center; }
  .roue { width: 3rem; height: 3rem; border: 4px solid #fed7aa; border-top-color: #EA580C; border-radius: 50%; animation: tourne 0.9s linear infinite; }
  h1 { margin: 0; font-size: 1.25rem; }
  p { margin: 0; color: #57534e; max-width: 22rem; }
  @keyframes tourne { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .roue { animation-duration: 3s; } }
</style>
</head>
<body>
<div class="roue" role="status" aria-label="Import en cours"></div>
<h1>Import de la recette en cours…</h1>
<p>L’IA lit, range puis relit la recette. Cela peut prendre jusqu’à une minute, la fiche s’ouvrira toute seule.</p>
`;
