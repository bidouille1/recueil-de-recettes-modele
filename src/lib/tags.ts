/** Minuscules, sans accents ni espaces superflus : « Végétarien » et « vegetarien » se valent. */
export function cleTag(tag: string): string {
  return tag
    .toLowerCase()
    .replace(/œ/g, "oe")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Renvoie l'orthographe déjà utilisée si le tag existe (à la casse et aux accents près), sinon la saisie nettoyée. */
export function tagExistantOuSaisi(saisie: string, existants: string[]): string {
  const propre = saisie.trim().replace(/\s+/g, " ");
  const cle = cleTag(propre);
  return existants.find((t) => cleTag(t) === cle) ?? propre;
}

/** Tags existants qui commencent par, ou contiennent, ce que l'utilisateur tape. */
export function suggererTags(saisie: string, existants: string[], dejaPris: string[], max = 8): string[] {
  const cle = cleTag(saisie);
  const pris = new Set(dejaPris.map(cleTag));
  const libres = existants.filter((t) => !pris.has(cleTag(t)));
  if (!cle) return libres.slice(0, max);
  const debut = libres.filter((t) => cleTag(t).startsWith(cle));
  const reste = libres.filter((t) => !cleTag(t).startsWith(cle) && cleTag(t).includes(cle));
  return [...debut, ...reste].slice(0, max);
}
