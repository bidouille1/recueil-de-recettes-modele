type RecetteComparable = { id: string; titre: string; lienOrigine: string | null };

export function cleLien(lien: string | null): string | null {
  if (!lien) return null;
  try {
    const u = new URL(lien);
    const hote = u.hostname.replace(/^(?:www|m)\./, "");
    const chemin = u.pathname.replace(/\/+$/, "");
    // Réseaux sociaux : les paramètres changent à chaque partage du même post.
    if (/(?:instagram|tiktok)\.com$/.test(hote)) return hote + chemin;
    for (const p of [...u.searchParams.keys()]) {
      if (/^(?:utm_|fbclid|gclid|mibextid|igsh)/.test(p)) u.searchParams.delete(p);
    }
    return hote + chemin + u.search;
  } catch {
    return null;
  }
}

function cleTitre(titre: string): string | null {
  const cle = titre
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\d]/gu, "");
  return !cle || /^recette(?:acompleter|sanstitre)/.test(cle) ? null : cle;
}

/** Pour chaque recette en double possible (même lien ou même titre), la liste des autres recettes concernées. */
export function trouverDoublons<T extends RecetteComparable>(recettes: T[]): Map<string, T[]> {
  const parCle = new Map<string, T[]>();
  for (const r of recettes) {
    const lien = cleLien(r.lienOrigine);
    const titre = cleTitre(r.titre);
    for (const cle of [lien && `lien:${lien}`, titre && `titre:${titre}`]) {
      if (cle) parCle.set(cle, [...(parCle.get(cle) ?? []), r]);
    }
  }
  const doublons = new Map<string, T[]>();
  for (const groupe of parCle.values()) {
    if (groupe.length < 2) continue;
    for (const r of groupe) {
      const autres = doublons.get(r.id) ?? [];
      for (const autre of groupe) {
        if (autre.id !== r.id && !autres.some((x) => x.id === autre.id)) autres.push(autre);
      }
      doublons.set(r.id, autres);
    }
  }
  return doublons;
}
