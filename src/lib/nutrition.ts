export type Lettre = "A" | "B" | "C" | "D" | "E";

/** Étiquette « note A » à « note E », pour filtrer et croiser avec les autres tags. */
export const tagDeNote = (lettre: Lettre) => `note ${lettre}`;

/** Les tags avec la seule étiquette de note qui correspond à la lettre. */
export function avecTagDeNote(tags: string[], lettre: Lettre | null): string[] {
  const autres = tags.filter((t) => !/^note [A-E]$/.test(t));
  return lettre ? [...autres, tagDeNote(lettre)] : autres;
}

export type NoteSante = {
  version: 2;
  /** Null quand il manque trop d'informations pour donner une note honnête. */
  lettre: Lettre | null;
  /** Ingrédients qui n'ont pas pu être comptés. */
  manquants: string[];
  /** Ingrédients au moment du calcul : s'ils ont changé depuis, la note est périmée. */
  signature: string;
};

export function signatureIngredients(
  groupes: { ingredients: { nom?: string | null; quantiteMetrique?: string | null; uniteMetrique?: string | null }[] }[],
): string {
  return groupes
    .flatMap((g) => g.ingredients.map((i) => [i.nom ?? "", i.quantiteMetrique ?? "", i.uniteMetrique ?? ""].join("|")))
    .join("\n");
}
