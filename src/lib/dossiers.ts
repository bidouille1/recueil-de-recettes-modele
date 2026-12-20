/** Dossiers présents d'emblée sur la page d'accueil, dans cet ordre. */
export const DOSSIERS_DE_BASE = [
  "Apéritif",
  "Entrée",
  "Plat",
  "Dessert",
  "Pain et viennoiserie",
  "Salaison",
] as const;

/** Valeur de filtre réservée : les recettes qui n'ont encore aucun dossier. */
export const SANS_DOSSIER = "_sans";

export const LONGUEUR_MAX_DOSSIER = 40;

/** Un sous-dossier s'écrit « Parent/Enfant » : « Plat/Soupe ». */
export const SEPARATEUR_DOSSIER = "/";

/** Le dossier de la recette est ce dossier, ou l'un de ses sous-dossiers. */
export function estDans(dossierRecette: string | null | undefined, cible: string): boolean {
  return !!dossierRecette && (dossierRecette === cible || dossierRecette.startsWith(cible + SEPARATEUR_DOSSIER));
}

/** « Plat/Soupe » devient « Soupe ». */
export function nomCourt(chemin: string): string {
  return chemin.slice(chemin.lastIndexOf(SEPARATEUR_DOSSIER) + 1);
}

/** « Plat/Soupe » devient « Plat » ; un dossier de premier niveau n'a pas de parent (""). */
export function parentDe(chemin: string): string {
  const i = chemin.lastIndexOf(SEPARATEUR_DOSSIER);
  return i < 0 ? "" : chemin.slice(0, i);
}

/** Le dossier et tous ses parents : « A/B/C » donne « A », « A/B », « A/B/C ». */
export function cheminsAvecParents(chemin: string): string[] {
  const morceaux = chemin.split(SEPARATEUR_DOSSIER);
  return morceaux.map((_, i) => morceaux.slice(0, i + 1).join(SEPARATEUR_DOSSIER));
}
