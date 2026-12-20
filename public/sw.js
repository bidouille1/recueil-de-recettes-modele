// Service worker du Recueil de Recettes : une seule mission.
// Quand une recette est partagée vers l'appli, le téléphone envoyait d'abord tout (photo comprise)
// au serveur, et rien ne s'affichait pendant ce temps. Ici, la page « Import en cours » s'affiche
// tout de suite, et l'envoi au serveur se fait pendant qu'elle est à l'écran.
// Tout le reste passe sans être touché : rien n'est mis en cache.

const IMPORT = "/api/recettes/importer";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "POST" || req.mode !== "navigate" || new URL(req.url).pathname !== IMPORT) return;
  event.respondWith(importerAvecAttente(req));
});

const echapper = (texte) => JSON.stringify(texte).replace(/</g, "\\u003c");
const aller = (chemin) => `<script>location.replace(${echapper(chemin)});</script></body></html>`;
const erreur = (message) => `/recettes/nouvelle?erreur=${encodeURIComponent(message)}`;

async function importerAvecAttente(req) {
  const corps = await req.formData();
  const encoder = new TextEncoder();
  const flux = new ReadableStream({
    async start(controller) {
      controller.enqueue(encoder.encode(PAGE_ATTENTE));
      let fin;
      try {
        const res = await fetch(IMPORT, { method: "POST", body: corps, credentials: "same-origin" });
        if (res.redirected) {
          const u = new URL(res.url);
          fin = aller(u.pathname + u.search);
        } else {
          // La réponse du serveur se termine par le script qui ouvre la fiche (ou l'erreur).
          const html = await res.text();
          const scripts = html.match(/<script>location\.replace\([\s\S]*?<\/script>/g);
          fin = scripts ? scripts[scripts.length - 1] + "</body></html>" : aller(erreur("Erreur lors de l'import."));
        }
      } catch {
        fin = aller(erreur("Pas de connexion. Réessaie le partage quand le réseau revient."));
      }
      controller.enqueue(encoder.encode(fin));
      controller.close();
    },
  });
  return new Response(flux, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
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
