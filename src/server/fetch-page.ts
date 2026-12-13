function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/**
 * Récupère le texte visible, la légende (og:description) et la photo
 * d'illustration (og:image) d'une page web publique — qu'il s'agisse d'un
 * site de recettes classique ou d'un post Instagram/Facebook/TikTok partagé
 * explicitement par l'utilisateur. Décision utilisateur du 2026-06-21 :
 * lire la page du post précis qu'il partage (pas de scraping en masse) est
 * autorisée même pour les réseaux sociaux, malgré la règle initiale du
 * cahier des charges — voir §2.1. Le résultat reste imprévisible (murs de
 * connexion, structure changeante), le collage manuel reste le repli.
 *
 * Important : les balises sont extraites sur le HTML BRUT (non décodé) — si
 * on décode les entités avant (ex: `&quot;` → `"`), une légende contenant un
 * guillemet échappé tronque le regex `content="...".` Le décodage ne
 * s'applique qu'APRÈS, sur le contenu déjà extrait.
 */
export async function recupererPage(
  url: string,
): Promise<{ texte: string; description: string | null; imageUrl: string | null }> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; recueil-de-recettes/1.0)" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { texte: "", description: null, imageUrl: null };
    const rawHtml = await res.text();
    // Certains sites (Marmiton...) encodent le ":" des noms d'attributs en
    // entité numérique (`og&#x3A;image`) — on décode UNIQUEMENT ça avant de
    // matcher les balises, sans toucher au reste (decodeEntities complet sur
    // tout le HTML casserait la capture `content="..."` si une légende
    // contient un guillemet échappé, ex: &quot; redevenu un " littéral avant
    // que le regex n'ait fini de capturer la valeur).
    const html = rawHtml.replace(/&#x3a;/gi, ":").replace(/&#58;/g, ":");

    const ogImage =
      /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(html) ??
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i.exec(html);
    let imageUrl = ogImage?.[1] ? decodeEntities(ogImage[1]) : null;
    if (imageUrl) {
      try {
        imageUrl = new URL(imageUrl, url).toString();
      } catch {
        imageUrl = null;
      }
    }

    const ogDescription =
      /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i.exec(html) ??
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:description["']/i.exec(html);
    const description = ogDescription?.[1] ? decodeEntities(ogDescription[1]).trim() : null;

    const texte = decodeEntities(html)
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 8000);

    return { texte, description, imageUrl };
  } catch {
    return { texte: "", description: null, imageUrl: null };
  }
}
