import OpenAI from "openai";
import { env } from "~/env";
import { normaliserEtapes, normaliserGroupes, type Etape, type GroupeIngredients, type SourceType } from "~/server/db/schema";

export const groq = new OpenAI({
  apiKey: env.GROQ_API_KEY,
  baseURL: "https://api.groq.com/openai/v1",
});

export type RecetteStructuree = {
  titre: string;
  groupes: GroupeIngredients[];
  etapes: Etape[];
  nombrePersonnes: number | null;
  modeCuisson: string | null;
};

const SYSTEM_PROMPT = `Tu structures des recettes de cuisine à partir d'un texte brut (légende Instagram/TikTok, transcription audio, ou texte OCR).
TRADUCTION : si le texte source n'est pas en français (anglais, etc.), traduis le titre, les noms d'ingrédients et les étapes en français dans ta réponse. Garde le sens exact, ne reformule pas au-delà de la traduction.
Réponds UNIQUEMENT avec un objet JSON valide, sans markdown, au format exact :
{
  "titre": string,
  "groupes": [
    {
      "titre": string|null,
      "ingredients": [{ "nom": string, "quantiteMetrique": string|null, "uniteMetrique": string|null }]
    }
  ],
  "etapes": [{ "numero": number, "texte": string }],
  "nombrePersonnes": number|null,
  "modeCuisson": string|null
}
GROUPES D'INGRÉDIENTS : si la recette divise ses ingrédients en sections nommées (ex: "Pour la pâte", "Pour le glaçage", "Garniture"…), crée un groupe par section avec son titre exact traduit en français. Si tous les ingrédients forment une seule liste sans titre de section, crée un seul groupe avec "titre": null.
RÈGLE DE FORMAT STRICTE : "quantiteMetrique" contient UNIQUEMENT le nombre, JAMAIS l'unité (l'unité va exclusivement dans "uniteMetrique" — ne la répète jamais dans le nombre, sinon ça s'affiche en double).
- Format du nombre : virgule comme séparateur décimal, espace comme séparateur de milliers, 2 décimales si non entier (ex: "150,00", "1 200,50", "2").
- Garde la quantité et l'unité EXACTES de la source, métriques ou impériales (ex: "g", "kg", "ml", "cl", "oz", "lb", "tasse", "cuillère à soupe", "cuillère à café"). Ne convertis JAMAIS : l'application calcule elle-même l'équivalent.
- Une fourchette reste une fourchette, dans "quantiteMetrique" (ex: "200 à 250", "1 à 2"). N'omets jamais une quantité donnée par la source.
- Si la source donne déjà les deux systèmes (ex: "200 g / 7 oz"), garde uniquement la valeur métrique.
- Si un mot est noté [illisible], recopie [illisible] tel quel, ne le devine pas.
Si une info est absente de la source, mets null.
Une liste d'ingrédients SANS étapes est exploitable : remplis les groupes et laisse "etapes": []. Si la source présente plusieurs plats, crée un groupe par plat.
RÈGLE ABSOLUE : n'invente JAMAIS un ingrédient, une étape, ou un titre de plat qui n'est pas explicitement présent dans le texte fourni. Si le texte ne décrit pas une recette de façon exploitable (ex: juste une URL, un texte hors-sujet, ou un texte trop vague), réponds avec "titre": "Recette à compléter manuellement", "groupes": [], "etapes": [], "nombrePersonnes": null, "modeCuisson": null — ne fabrique rien.`;

const VERIFICATION_PROMPT = `${SYSTEM_PROMPT}

TA MISSION ICI EST LA RELECTURE : on te donne la SOURCE et la FICHE qui en a été tirée par une autre IA. Compare-les ligne par ligne et renvoie la fiche complète corrigée, dans le même format JSON.
- Tout (titre, titres de groupes, ingrédients, unités écrites en toutes lettres, étapes, mode de cuisson) doit être en français. Traduis ce qui ne l'est pas. Un nom propre sans équivalent français (ex: "Bulgogi", "gochujang") s'écrit en alphabet latin.
- Le titre et CHAQUE nom d'ingrédient doivent être traduits, même si la fiche les a laissés dans la langue d'origine : "豚こま肉" devient "émincé de porc", "cebolletas" devient "cébettes". Aucun caractère japonais, chinois, coréen, cyrillique ou arabe ne doit rester.
- Corrige les quantités, unités et mots qui diffèrent de la source, ajoute les ingrédients ou étapes de la source qui manquent, retire ce qui n'est pas dans la source.
- Si la fiche est vide mais que la source contient une vraie recette ou une liste d'ingrédients, remplis-la depuis la source. Sinon laisse-la vide.
- Ce qui est déjà juste et en français doit être recopié à l'identique, sans reformuler.`;

// Modèles en ordre de préférence — si l’un est retiré (404) ou a atteint son quota (413, 429), on tente le suivant.
const GROQ_MODELS = [
  "qwen/qwen3.8-27b",
  "openai/gpt-oss-120b",
];

async function callGroqWithFallback(
  messages: OpenAI.Chat.ChatCompletionMessageParam[],
  modeles: string[] = GROQ_MODELS,
) {
  let lastError: unknown;
  for (const model of modeles) {
    try {
      return await groq.chat.completions.create({
        model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages,
      }, { maxRetries: model === modeles.at(-1) ? 2 : 0 });
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 404 || status === 413 || status === 429 || status === 400) {
        lastError = err;
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

export async function structurerRecette(texteBrut: string): Promise<RecetteStructuree> {
  const completion = await callGroqWithFallback([
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: texteBrut },
  ]);
  return lireReponse(completion);
}

/** Texte resté dans un autre alphabet. Un nom d'origine entre parenthèses est accepté : "Bulgogi (불고기)". */
function resteNonTraduit(r: RecetteStructuree): boolean {
  const textes = [
    r.titre,
    r.modeCuisson ?? "",
    ...r.groupes.flatMap((g) => [g.titre ?? "", ...g.ingredients.flatMap((i) => [i.nom, i.uniteMetrique ?? ""])]),
    ...r.etapes.map((e) => e.texte),
  ];
  return textes.some((t) =>
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Thai}]/u.test(
      t.replace(/[(（][^)）]*[)）]/g, ""),
    ),
  );
}

/**
 * Seconde lecture : compare la fiche à sa source et finit la traduction. Un
 * autre modèle relit en premier, il ne refait pas les mêmes erreurs et a son
 * propre quota.
 */
export async function verifierRecette(texteBrut: string, fiche: RecetteStructuree): Promise<RecetteStructuree> {
  const relire = async (aRelire: RecetteStructuree, modeles: string[]) =>
    lireReponse(
      await callGroqWithFallback(
        [
          { role: "system", content: VERIFICATION_PROMPT },
          { role: "user", content: `SOURCE :\n${texteBrut}\n\nFICHE :\n${JSON.stringify(aRelire)}` },
        ],
        modeles,
      ),
    );
  let relue = await relire(fiche, [...GROQ_MODELS].reverse());
  if (resteNonTraduit(relue)) relue = await relire(relue, GROQ_MODELS);
  if (resteNonTraduit(relue)) throw new Error("La fiche n'est pas entièrement traduite.");
  const nbQuantites = (r: RecetteStructuree) =>
    r.groupes.flatMap((g) => g.ingredients).filter((i) => i.quantiteMetrique?.trim()).length;
  const perdue =
    nbQuantites(relue) < nbQuantites(fiche) ||
    (fiche.groupes.length > 0 && relue.groupes.length === 0) || (fiche.etapes.length > 0 && relue.etapes.length === 0);
  if (perdue) throw new Error("La relecture a vidé une partie de la fiche.");
  return { ...relue, titre: relue.titre.trim() || fiche.titre };
}

function lireReponse(completion: OpenAI.Chat.ChatCompletion): RecetteStructuree {
  const raw = completion.choices[0]?.message.content;
  if (!raw) throw new Error("Groq n'a renvoyé aucun contenu.");
  const parsed = JSON.parse(raw) as Partial<RecetteStructuree> & { ingredients?: unknown[] };
  // Garde-fou : normalise le format (groupes ou ancienne liste plate).
  const groupes = normaliserGroupes(parsed.groupes?.length ? parsed.groupes : parsed.ingredients)
    .map((g) => ({ ...g, ingredients: g.ingredients.filter((ing) => ing.nom?.trim()) }))
    .filter((g) => g.ingredients.length > 0);
  return {
    titre: parsed.titre ?? "",
    groupes,
    etapes: normaliserEtapes(parsed.etapes),
    nombrePersonnes: parsed.nombrePersonnes ?? null,
    modeCuisson: parsed.modeCuisson ?? null,
  };
}

export type RecettePourClassement = { id: string; titre: string; ingredients: string[] };

function promptDossiers(dossiers: string[]): string {
  return `Tu ranges des recettes de cuisine, chacune dans UN seul dossier parmi : ${dossiers.map((d) => `« ${d} »`).join(", ")}.
Repères : « Entrée » = ce qu'on sert avant le plat (salade, velouté, terrine, tartare, petite tarte salée). « Plat » = le plat principal d’un repas, y compris les plats et accompagnements de légumes. « Dessert » = tout ce qui est sucré (gâteau, tarte sucrée, crème, glace, biscuit). « Apéritif » = bouchées, dips, toasts, cakes salés, ce qu'on grignote avant le repas. « Pain et viennoiserie » = pains, brioches, croissants, galettes et wraps de céréales. Pour un autre dossier, fie-toi à son nom. Un sous-dossier s’écrit « Parent/Enfant » (ex : « Plat/Soupe ») : choisis-le quand il correspond précisément, sinon le dossier parent.
Réponds UNIQUEMENT avec un objet JSON valide : {"resultats":[{"id":string,"dossier":string|null}]}, une entrée par recette reçue, avec son id exact.
RÈGLES : choisis uniquement un dossier de la liste, écrit exactement comme dans la liste. Si tu hésites entre deux dossiers, ou si le titre et les ingrédients ne suffisent pas, mets null : ne devine pas.`;
}

/**
 * Choisit un dossier pour chaque recette, d'après son titre et ses ingrédients.
 * Renvoie seulement les recettes pour lesquelles la réponse est sûre et fait
 * partie de la liste : les autres restent sans dossier.
 */
export async function classerDossiers(
  recettes: RecettePourClassement[],
  dossiers: string[],
): Promise<Map<string, string>> {
  const resultat = new Map<string, string>();
  if (recettes.length === 0 || dossiers.length === 0) return resultat;
  const completion = await callGroqWithFallback([
    { role: "system", content: promptDossiers(dossiers) },
    {
      role: "user",
      content: JSON.stringify(recettes.map((r) => ({ id: r.id, titre: r.titre, ingredients: r.ingredients.slice(0, 15) }))),
    },
  ]);
  const brut = completion.choices[0]?.message.content;
  if (!brut) return resultat;
  const lu = JSON.parse(brut) as { resultats?: { id?: unknown; dossier?: unknown }[] };
  const permis = new Map(dossiers.map((d) => [d.toLowerCase(), d]));
  const ids = new Set(recettes.map((r) => r.id));
  for (const r of lu.resultats ?? []) {
    if (typeof r.id !== "string" || typeof r.dossier !== "string" || !ids.has(r.id)) continue;
    const nom = permis.get(r.dossier.trim().toLowerCase());
    if (nom) resultat.set(r.id, nom);
  }
  return resultat;
}

export function detectSourceType(url: string | null): SourceType {
  if (!url) return "site_web";
  if (url.includes("instagram.com")) return "instagram";
  if (url.includes("facebook.com") || url.includes("fb.watch")) return "facebook";
  if (url.includes("tiktok.com")) return "tiktok";
  return "site_web";
}

const PROMPT_ALIMENTS = `Tu relies des ingrédients de recette à une table officielle d'aliments. Tu ne donnes JAMAIS de calories. Réponds en JSON : {"r":[{"i":numéro de l'ingrédient,"a":numéro du candidat ou null,"p":poids ou null,"n":true ou false}]}, une entrée par ingrédient.
- "a" : le candidat qui est le MÊME aliment, sinon un équivalent nutritionnel très proche. De préférence cru, nature, « aliment moyen ». Si aucun ne convient vraiment, null : n'en force jamais un (un beurre de cajou n'est pas du beurre, une crème liquide n'est pas une crème dessert).
- "p" : poids comestible moyen en grammes d'UNE unité indiquée (pièce, gousse, pincée, bouquet, sachet...). Pour l'unité "ml", poids d'UN millilitre de cet ingrédient (eau 1, huile 0.92, farine 0.55, sucre 0.85, herbes hachées 0.2). Donne TOUJOURS un poids quand il y a une unité autre que "g" : 1 oignon 110, 1 gousse ou 1 cube d'ail surgelé 5, 1 oeuf 50. null seulement si l'unité est "g" ou s'il n'y a pas de quantité.
- "n" : true si l'ingrédient est négligeable en calories dans une recette (sel, poivre, épices et mélanges d'épices, herbes, eau, bouillon, levure, vinaigre). false pour tout le reste, surtout huile, beurre, sucre, viande, féculents.`;

export type LienAliment = { aliment: number | null; poids: number | null; negligeable: boolean };

/** Relie chaque ingrédient (par sa position) à un aliment de la table nutritionnelle. */
export async function relierAliments(
  ingredients: { nom: string; unite: string | null; candidats: string[] }[],
): Promise<Map<number, LienAliment>> {
  const liste = ingredients
    .map((ing, i) =>
      [
        `${i}. ${ing.nom} | unité : ${ing.unite ?? "aucune quantité"}`,
        ...(ing.candidats.length ? ing.candidats.map((c, j) => `  ${j}) ${c.slice(0, 80)}`) : ["  (aucun candidat)"]),
      ].join("\n"),
    )
    .join("\n");
  const res = await callGroqWithFallback(
    [
      { role: "system", content: PROMPT_ALIMENTS },
      { role: "user", content: liste },
    ],
    [...GROQ_MODELS].reverse(),
  );
  const brut = JSON.parse(res.choices[0]?.message.content ?? "{}") as {
    r?: { i?: unknown; a?: unknown; p?: unknown; n?: unknown }[];
  };
  const liens = new Map<number, LienAliment>();
  for (const l of Array.isArray(brut.r) ? brut.r : []) {
    if (typeof l.i !== "number") continue;
    liens.set(l.i, {
      aliment: typeof l.a === "number" ? l.a : null,
      poids: typeof l.p === "number" && l.p > 0 ? l.p : null,
      negligeable: l.n === true,
    });
  }
  return liens;
}
