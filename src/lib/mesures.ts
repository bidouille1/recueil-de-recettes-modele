type Mesure = {
  genre: "masse" | "volume" | "longueur";
  /** Valeur en g, ml ou cm pour 1 unité. */
  facteur: number;
  systeme: "metrique" | "imperial";
  /** Cuillères et tasses : nom anglais à afficher (singulier, pluriel). */
  anglais?: [string, string];
};

const CUILLERE = "c(?:uil(?:l?ere)?s?)?a";
const FORME = "(?:rases?|bombees?)?";

const MESURES: [RegExp, Mesure][] = [
  [/^(?:g|gr|grs|grammes?)$/, { genre: "masse", facteur: 1, systeme: "metrique" }],
  [/^(?:kg|kgs|kilos?|kilogrammes?)$/, { genre: "masse", facteur: 1000, systeme: "metrique" }],
  [/^(?:ml|millilitres?)$/, { genre: "volume", facteur: 1, systeme: "metrique" }],
  [/^(?:cl|centilitres?)$/, { genre: "volume", facteur: 10, systeme: "metrique" }],
  [/^(?:dl|decilitres?)$/, { genre: "volume", facteur: 100, systeme: "metrique" }],
  [/^(?:l|litres?)$/, { genre: "volume", facteur: 1000, systeme: "metrique" }],
  [/^(?:cm|centimetres?)$/, { genre: "longueur", facteur: 1, systeme: "metrique" }],
  [/^(?:oz|onces?|ounces?)$/, { genre: "masse", facteur: 28.35, systeme: "imperial" }],
  [/^(?:lbs?|livres?|pounds?)$/, { genre: "masse", facteur: 453.6, systeme: "imperial" }],
  [/^(?:floz|oncesliquides?)$/, { genre: "volume", facteur: 29.57, systeme: "imperial" }],
  [/^(?:pouces?|inch(?:es)?)$/, { genre: "longueur", facteur: 2.54, systeme: "imperial" }],
  [/^(?:tasses?|cups?)$/, { genre: "volume", facteur: 240, systeme: "imperial", anglais: ["cup", "cups"] }],
  [
    new RegExp(`^(?:${CUILLERE}s(?:oupe)?${FORME}|csoupe|tbsp|tablespoons?|cucharadas?|大さじ)$`),
    { genre: "volume", facteur: 15, systeme: "imperial", anglais: ["tbsp", "tbsp"] },
  ],
  [
    new RegExp(`^(?:${CUILLERE}(?:c|cafe|the)${FORME}|cc${FORME}|tsp|teaspoons?|cucharaditas?|小さじ)$`),
    { genre: "volume", facteur: 5, systeme: "imperial", anglais: ["tsp", "tsp"] },
  ],
];

function trouverMesure(unite: string): Mesure | null {
  const cle = unite
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\s.,]/g, "");
  return MESURES.find(([re]) => re.test(cle))?.[1] ?? null;
}

const FRACTIONS: Record<string, string> = { "½": "1/2", "¼": "1/4", "¾": "3/4", "⅓": "1/3", "⅔": "2/3", "⅛": "1/8" };

function lireNombre(s: string): number | null {
  const t = s.trim();
  const fraction = /^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(t);
  if (fraction) {
    const diviseur = Number(fraction[3]);
    return diviseur ? Number(fraction[1] ?? 0) + Number(fraction[2]) / diviseur : null;
  }
  if (!/^\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?$/.test(t)) return null;
  return Number(t.replace(/[\s\u00a0\u202f]/g, "").replace(",", "."));
}

/** Lit "150,00", "1/2", "1 ½", "2 à 3", "10-15". Renvoie une ou deux bornes, ou null si ce n'est pas un nombre. */
function lireQuantite(s: string): number[] | null {
  const t = s.replace(/[½¼¾⅓⅔⅛]/g, (c) => ` ${FRACTIONS[c]}`).trim();
  const bornes = t.split(/\s*[-–]\s*|\s+(?:à|ou)\s+/).map(lireNombre);
  if (bornes.length > 2 || bornes.some((n) => n === null)) return null;
  return bornes as number[];
}

function formaterNombre(n: number): string {
  const decimales = n >= 100 ? 0 : n >= 1 ? 1 : 2;
  return n.toLocaleString("fr-FR", { maximumFractionDigits: decimales }).replace(/[\u00a0\u202f]/g, " ");
}

/** Cuillères et tasses se mesurent en fractions : "1 1/2 cups" plutôt que "1,5 cups". */
function formaterFraction(n: number): string {
  const entier = Math.floor(n);
  const fraction = Object.values(FRACTIONS).find((f) => Math.abs(lireNombre(f)! - (n - entier)) < 0.02);
  return fraction ? [entier || null, fraction].filter(Boolean).join(" ") : formaterNombre(n);
}

function formaterBornes(bornes: number[], unite: string, formater = formaterNombre): string {
  return `${bornes.map(formater).join(" à ")} ${unite}`;
}

function versMetrique(m: Mesure, bornes: number[]): string {
  const base = bornes.map((n) => n * m.facteur);
  const grand = Math.min(...base) >= 1000;
  if (m.genre === "longueur") return formaterBornes(base, "cm");
  if (m.genre === "masse") return grand ? formaterBornes(base.map((n) => n / 1000), "kg") : formaterBornes(base, "g");
  return grand ? formaterBornes(base.map((n) => n / 1000), "L") : formaterBornes(base, "ml");
}

function versImperial(m: Mesure, bornes: number[]): string {
  if (m.anglais) return formaterBornes(bornes, Math.max(...bornes) > 1 ? m.anglais[1] : m.anglais[0], formaterFraction);
  const base = bornes.map((n) => n * m.facteur);
  if (m.genre === "longueur") {
    const pouces = base.map((n) => Math.round((n / 2.54) * 10) / 10);
    return formaterBornes(pouces, Math.max(...pouces) >= 2 ? "pouces" : "pouce");
  }
  if (m.genre === "masse") {
    return Math.min(...base) >= 453.6
      ? formaterBornes(base.map((n) => n / 453.6), "lb")
      : formaterBornes(base.map((n) => n / 28.35), "oz");
  }
  return formaterBornes(base.map((n) => n / 29.57), "fl oz");
}

export type QuantiteAffichee = { metrique: string; imperial: string | null };

function propre(s: string | null | undefined): string {
  const t = (s ?? "").trim();
  return t === "undefined" || t === "null" ? "" : t;
}

/** Sépare nombre et unité quand l'IA les a rangés dans le même champ ("150g", "3 cuillères à soupe"). */
function separer(ing: { quantiteMetrique?: string | null; uniteMetrique?: string | null }) {
  const quantite = propre(ing.quantiteMetrique);
  const unite = propre(ing.uniteMetrique);
  const colle = /^([\d\s.,/½¼¾⅓⅔⅛-]*[\d½¼¾⅓⅔⅛])\s*(\D.*)$/.exec(quantite || unite);
  if (colle && trouverMesure(colle[2]!) && (!quantite || !unite || trouverMesure(unite))) {
    return { quantite: colle[1]!.trim(), unite: colle[2]!.trim() };
  }
  return { quantite, unite };
}

export type QuantiteChiffree = { valeur: number; genre: "g" | "ml" | "unite"; unite: string };

/** Quantité en grammes, en millilitres ou en nombre d'unités (pièces, gousses...). Null si elle n'est pas chiffrée. */
export function chiffrerQuantite(ing: Parameters<typeof separer>[0]): QuantiteChiffree | null {
  const { quantite, unite } = separer(ing);
  const bornes = quantite ? lireQuantite(quantite) : null;
  if (!bornes) return null;
  const moyenne = bornes.reduce((s, n) => s + n, 0) / bornes.length;
  const mesure = trouverMesure(unite);
  if (mesure?.genre === "masse") return { valeur: moyenne * mesure.facteur, genre: "g", unite };
  if (mesure?.genre === "volume") return { valeur: moyenne * mesure.facteur, genre: "ml", unite };
  return { valeur: moyenne, genre: "unite", unite };
}

/**
 * Quantité à afficher dans les deux systèmes. Seules les vraies mesures sont
 * converties : "2 gousses" ou "1 pincée" restent telles quelles (imperial = null).
 */
export function afficherQuantite(ing: {
  quantiteMetrique?: string | null;
  uniteMetrique?: string | null;
}): QuantiteAffichee {
  const { quantite, unite } = separer(ing);

  const original = [quantite.replace(/(\d),0+(?!\d)/g, "$1"), unite].filter(Boolean).join(" ");
  const mesure = trouverMesure(unite);
  const bornes = quantite ? lireQuantite(quantite) : null;
  if (!mesure || !bornes) return { metrique: original, imperial: null };

  const metrique = mesure.systeme === "metrique" ? original : versMetrique(mesure, bornes);
  return {
    metrique: mesure.anglais ? `${original} (${metrique})` : metrique,
    imperial: versImperial(mesure, bornes),
  };
}

/** Version sur une ligne, pour le PDF et l'email. */
export function quantiteEnLigne(ing: Parameters<typeof afficherQuantite>[0]): string {
  const { metrique, imperial } = afficherQuantite(ing);
  return [metrique, imperial].filter(Boolean).join(" / ");
}

const NOMBRE = "\\d+(?:[.,]\\d+)?";
const MESURE_DANS_TEXTE = new RegExp(
  `(?<![\\d.,/])(${NOMBRE})(?:\\s*(-|–|à)\\s*(${NOMBRE}))?\\s*(°\\s?[CF]?|kg|g|ml|cl|dl|l|L|cm|oz|lbs?)(?![\\p{L}\\d'’°/])`,
  "gu",
);

/** Ajoute l'équivalent entre parenthèses aux mesures et températures d'un texte libre (étapes, noms). */
export function annoterMesures(texte: string): string {
  return texte.replace(MESURE_DANS_TEXTE, (tout: string, a: string, _sep: string, b: string | undefined, unite: string, position: number) => {
    const suite = texte.slice(position + tout.length);
    if (/^\s*[(/]\s*\d[^)]*(?:°|oz|lb|pouce|cup|g\b|ml|cm)/.test(suite)) return tout;
    // Seconde moitié d'une mesure déjà donnée dans les deux systèmes : "180 °C (350 °F)".
    if (/(?:°\s?[CF]?|\b(?:kg|g|ml|cl|dl|l|cm|oz|lbs?))\s*[(/]\s*$/i.test(texte.slice(0, position))) return tout;
    const bornes = [a, b].filter((n): n is string => !!n).map((n) => Number(n.replace(",", ".")));
    if (unite.startsWith("°")) {
      const fahrenheit = unite.endsWith("F");
      const convertis = bornes.map((n) => Math.round((fahrenheit ? ((n - 32) * 5) / 9 : (n * 9) / 5 + 32) / 5) * 5);
      return `${tout} (${convertis.join(" à ")} ${fahrenheit ? "°C" : "°F"})`;
    }
    const mesure = trouverMesure(unite);
    if (!mesure) return tout;
    return `${tout} (${mesure.systeme === "metrique" ? versImperial(mesure, bornes) : versMetrique(mesure, bornes)})`;
  });
}
