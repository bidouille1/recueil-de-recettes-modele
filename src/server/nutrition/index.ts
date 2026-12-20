import type { Lettre, NoteSante } from "~/lib/nutrition";
import { signatureIngredients } from "~/lib/nutrition";
import { chiffrerQuantite } from "~/lib/mesures";
import { relierAliments } from "~/server/ai";
import type { GroupeIngredients } from "~/server/db/schema";
import table from "./ciqual.json";

// Table Ciqual 2020 de l'Anses (Licence Ouverte), valeurs pour 100 g :
// [nom, kcal, protéines, graisses saturées, sucres, sel, fibres, 0 autre | 1 fruit, légume, légumineuse | 2 idem séché]
// Les cases vides de la table d'origine sont remplacées par la valeur médiane des aliments voisins.
type Ligne = [string, number, number, number, number, number, number, number];
type Aliment = { nom: string; kcal: number; prot: number; sat: number; sucres: number; sel: number; fibres: number; fvl: number };
const ALIMENTS: Aliment[] = (table as Ligne[]).map(([nom, kcal, prot, sat, sucres, sel, fibres, fvl]) => ({
  nom,
  kcal,
  prot,
  sat,
  sucres,
  sel,
  fibres,
  fvl,
}));
const PAR_NOM = new Map(ALIMENTS.map((a) => [a.nom, a]));

// Ingrédients courants : toujours le même aliment de la table, pour que la note ne change pas d'un calcul à l'autre.
// Les motifs portent sur le nom normalisé (sans accents, en minuscules).
const FIXES: [RegExp, string][] = [
  [/^(?:spaghettis?|pates|tagliatelles|penne|linguines?|fusillis?)(?: seches| crues)?$/, "Pâtes sèches standard, crues"],
  [/^creme (?:de )?soja/, 'Préparation culinaire à base de soja, type "crème de soja"'],
  [/^burrata|^mozzarella/, "Mozzarella au lait de vache"],
  [/^pistaches?/, "Pistache, grillée"],
  [/^(?:beurre|puree) de cajou/, "Noix de cajou, grillée, non salée"],
  [/^pak ?cho[iy]/, "Chou chinois ou pak-choi ou pé-tsai, cru"],
  [/^pain (?:grille|frais|rassis)$|^pain$/, "Pain, baguette, courante"],
  [/^sucre(?: blanc| en poudre| semoule| grain)?$/, "Sucre blanc"],
  [/^oeufs?(?: entiers?)?$/, "Oeuf, cru"],
  [/^oignons? jaunes?/, "Oignon jaune, cru"],
  [/^oignons? rouges?/, "Oignon rouge, cru"],
  [/^oignons?$/, "Oignon, cru"],
  [/^(?:gousses? d )?ail$|^gousses? d ail/, "Ail, cru"],
  [/^carottes?$/, "Carotte, crue"],
  [/^tomates?$/, "Tomate, crue"],
  [/^huile d olive/, "Huile d'olive vierge extra"],
  [/^huile de sesame/, "Huile de sésame"],
  [/^eau(?: froide| chaude| tiede)?$/, "Eau minérale (aliment moyen)"],
  [/^sauce soja(?: salee)?$/, "Sauce soja, préemballée"],
  [/^lait de coco/, "Lait de coco ou Crème de coco"],
  [/^lentilles? corail/, "Lentille corail, sèche"],
  [/^parmesan/, "Parmesan"],
  [/^miel$/, "Miel"],
  [/^riz(?: blanc| basmati| thai)?$/, "Riz blanc, cru"],
  [/^boeuf (?:morceaux )?(?:a )?(?:mijoter|braiser|bourguignon)/, "Boeuf, à bourguignon ou pot-au-feu, cru"],
  [/^boeuf hache$/, "Boeuf, steak haché 15% MG, cru"],
  [/^pommes? de terre$/, "Pomme de terre, sans peau, crue"],
  [/^chocolat noir$/, "Chocolat noir à 40% de cacao minimum, à pâtisser, tablette"],
  [/^haricots? rouges?(?: en boite)?$/, "Haricot rouge, appertisé, égoutté"],
];

function fixe(nom: string): Aliment | undefined {
  const n = normaliser(nom);
  const trouve = FIXES.find(([motif]) => motif.test(n));
  return trouve ? PAR_NOM.get(trouve[1]) : undefined;
}

const MOTS_VIDES = new Set(
  "de du des la le les et ou un une a au aux en d l frais fraiche fraiches coupe coupee coupes hache hachee emince emincee petit petite petits gros grosse avec sans pour bien facultatif environ rince rape rapee".split(" "),
);

function normaliser(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Noms courants que la table écrit autrement.
const SYNONYMES: [RegExp, string][] = [
  [/\bmaizena\b|\bfecule de mais\b/, "amidon mais"],
  [/\bcebettes?\b|\boignons? (?:verts?|nouveaux?)\b/, "ciboule"],
  [/\bcreme (?:liquide|fluide|entiere|fleurette)\b/, "creme lait"],
  [/\b(?:beurre|puree) de cajou\b/, "noix cajou grillee non salee"],
  [/\b(?:beurre|puree) de cacahuetes?\b/, "beurre cacahuete arachide"],
  [/\b(?:beurre|puree) d amandes?\b/, "amande"],
  [/\bhuile neutre\b/, "huile vegetale moyen"],
  [/\bproteines? de soja\b|\bpst\b/, "proteine soja texturee"],
];

function motsDe(s: string): string[] {
  return normaliser(s)
    .split(" ")
    .filter((m) => m && !MOTS_VIDES.has(m))
    .map((m) => (m.length > 3 ? m.replace(/[sx]$/, "").replace(/e$/, "") : m));
}

const INDEX = ALIMENTS.map((aliment) => ({ aliment, mots: motsDe(aliment.nom), cru: /\bcrue?s?\b/.test(normaliser(aliment.nom)) }));

/** Aliments de la table dont le nom ressemble le plus à l'ingrédient. */
function candidats(nom: string, max: number): Aliment[] {
  const recherche = SYNONYMES.reduce((n, [re, par]) => n.replace(re, par), normaliser(nom));
  const mots = motsDe(recherche);
  return INDEX.map(({ aliment, mots: m, cru }) => {
    let score = 0;
    for (const x of mots) {
      const i = m.findIndex((y) => y === x || (x.length > 4 && y.startsWith(x)));
      if (i >= 0) score += i === 0 ? 3 : 1.5;
    }
    if (score > 0) score += (cru ? 0.6 : 0) + (aliment.nom.includes("aliment moyen") ? 0.5 : 0) - m.length * 0.08;
    return { aliment, score };
  })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((c) => c.aliment);
}

const borner = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Un point par seuil dépassé. */
const points = (v: number, seuils: number[]) => seuils.filter((s) => v > s).length;
const serie = (pas: number, n: number) => Array.from({ length: n }, (_, i) => pas * (i + 1));

/**
 * Note de A à E, d'après les seuils du Nutri-Score 2023 (aliments généraux), pour 100 g de plat.
 * Ce n'est pas un Nutri-Score officiel : la règle propre à la viande rouge n'est pas appliquée.
 */
function noter(parts: { aliment: Aliment; grammes: number }[]): Lettre {
  let poids = 0, kj = 0, sat = 0, sucres = 0, sel = 0, prot = 0, fibres = 0, frais = 0, seches = 0, feculents = 0, eau = 0;
  for (const { aliment: a, grammes } of parts) {
    const k = grammes / 100;
    const nom = a.nom.toLowerCase();
    poids += grammes;
    kj += a.kcal * 4.184 * k;
    sat += a.sat * k;
    sucres += a.sucres * k;
    sel += a.sel * k;
    prot += a.prot * k;
    fibres += a.fibres * k;
    if (a.fvl === 1) frais += grammes;
    if (a.fvl === 2) seches += grammes;
    if (/(sèche|sec\b|crue?s?\b)/.test(nom) && /^(riz|pâtes|nouille|vermicelle|lentille|pois |haricot|quinoa|semoule|boulgour|sarrasin)/.test(nom))
      feculents += grammes;
    if (/^eau|^bouillon(?!.*déshydraté(?! reconstitué))/.test(nom)) eau += grammes;
  }
  // Riz, pâtes et légumes secs absorbent de l'eau à la cuisson.
  poids += Math.max(0, feculents * 1.5 - eau);
  const pour100 = (v: number) => (v * 100) / poids;
  const partVegetale = (100 * (frais + 2 * seches)) / (poids + seches);

  const negatifs =
    points(pour100(kj), serie(335, 10)) +
    points(pour100(sat), serie(1, 10)) +
    points(pour100(sucres), [3.4, 6.8, 10, 14, 17, 20, 24, 27, 31, 34, 37, 41, 44, 48, 51]) +
    points(pour100(sel), serie(0.2, 20));
  const vegetaux = partVegetale > 80 ? 5 : partVegetale > 60 ? 2 : partVegetale > 40 ? 1 : 0;
  const score =
    negatifs -
    points(pour100(fibres), [3, 4.1, 5.2, 6.3, 7.4]) -
    vegetaux -
    (negatifs < 11 ? points(pour100(prot), [2.4, 4.8, 7.2, 9.6, 12, 14, 17]) : 0);
  return score <= 0 ? "A" : score <= 2 ? "B" : score <= 10 ? "C" : score <= 18 ? "D" : "E";
}

// Sans quantité, ces ingrédients pèsent trop dans un plat pour être ignorés.
const IMPORTANTS =
  /viande|boeuf|poulet|porc|veau|agneau|dinde|canard|jambon|lardon|saucisse|chorizo|poisson|saumon|thon|cabillaud|crevette|fromage|feta|burrata|mozzarella|^creme|mascarpone|chocolat|^pates|spaghetti|^riz|nouille|lentille|quinoa|^farine|pomme de terre|^pain/;

/**
 * Calcule la note santé. L'IA ne donne aucune valeur nutritionnelle : elle relie
 * l'ingrédient à un aliment de la table et estime le poids d'une pièce ou d'un
 * millilitre. La note vient de la table.
 */
export async function calculerNote(groupes: GroupeIngredients[]): Promise<NoteSante> {
  const ingredients = groupes.flatMap((g) => g.ingredients).filter((i) => i.nom?.trim());
  const max = ingredients.length > 18 ? 7 : 11;
  const lignes = ingredients.map((ing) => {
    const impose = fixe(ing.nom);
    return {
      nom: ing.nom.trim(),
      quantite: chiffrerQuantite(ing),
      impose,
      candidats: impose ? [impose] : candidats(ing.nom, max),
    };
  });
  const liens = await relierAliments(
    lignes.map((l) => ({
      nom: l.nom,
      unite: !l.quantite ? null : l.quantite.genre === "unite" ? l.quantite.unite || "pièce" : l.quantite.genre,
      candidats: l.candidats.map((c) => c.nom),
    })),
  );

  const parts: { aliment: Aliment; grammes: number }[] = [];
  const manquants: string[] = [];
  let incomplet = false;

  lignes.forEach((l, i) => {
    const lien = liens.get(i);
    const aliment = l.impose ?? (lien?.aliment != null ? l.candidats[lien.aliment] : undefined);
    const poids = lien?.poids;
    let grammes: number | null = null;
    if (l.quantite?.genre === "g") grammes = l.quantite.valeur;
    else if (l.quantite?.genre === "ml") grammes = l.quantite.valeur * borner(poids ?? 1, 0.1, 1.5);
    else if (l.quantite && poids) grammes = l.quantite.valeur * borner(poids, 0.1, 3000);

    if (aliment && grammes !== null) {
      parts.push({ aliment, grammes });
      return;
    }
    const important = IMPORTANTS.test(normaliser(l.nom));
    if (lien?.negligeable && !important) return;
    manquants.push(l.nom);
    // Un ingrédient chiffré mais introuvable, ou un ingrédient de poids sans quantité : pas de note.
    if (important || (grammes !== null && grammes >= 30)) incomplet = true;
  });

  const impossible = parts.length === 0 || incomplet || manquants.length * 2 > parts.length;
  return {
    version: 2,
    lettre: impossible ? null : noter(parts),
    manquants,
    signature: signatureIngredients(groupes),
  };
}
