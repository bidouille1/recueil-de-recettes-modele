// Classement d'une recette d'après ses ingrédients : viande, poisson, régime,
// origine. Ce sont des règles écrites à la main, pas une IA : le résultat est le
// même à chaque fois, se vérifie, et ne consomme pas le quota de Groq.
// Une étiquette n'est posée que sur un indice net ; dans le doute, rien.

type FicheAClasser = {
  titre: string;
  groupes: { ingredients: { nom: string }[] }[];
};

/** Minuscules, sans accents ni ponctuation : "Bœuf haché" devient "boeuf hache". */
function normaliser(texte: string): string {
  return texte
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/’/g, "'")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Le motif doit former un mot (ou une suite de mots) entier. */
function motif(source: string): RegExp {
  return new RegExp(`(?:^| )(?:${source})(?: |$)`);
}

type Espece = { tag: string; motif: RegExp };
const espece = (tag: string, source: string): Espece => ({ tag, motif: motif(source) });

const VIANDES: Espece[] = [
  espece("boeuf", "boeuf|steaks?|entrecotes?|bavettes?|rumsteck|onglet|paleron|macreuse|joue de boeuf"),
  espece(
    "porc",
    "porc|lard|lardons?|jambon|jambonneau|bacon|saucisson|chorizo|pancetta|guanciale|prosciutto|chipolatas?|andouille|boudin|rillettes|saucisses? (de porc|de toulouse)|poitrine (de porc|fumee|salee|demi sel)|travers",
  ),
  espece("poulet", "poulet|pilons?|ailes? de poulet|cuisses? de poulet|blancs? de poulet|aiguillettes? de poulet"),
  espece("dinde", "dinde|escalopes? de dinde"),
  espece("canard", "canard|magret|confit de canard"),
  espece("agneau", "agneau|gigot|mouton"),
  espece("veau", "veau"),
  espece("lapin", "lapin"),
];
/** Chair d'animal sans espèce précise. */
const VIANDE_SANS_ESPECE = motif("viandes?|viande hachee|saucisses?|volailles?|merguez|hache");

const POISSONS: Espece[] = [
  espece("saumon", "saumon"),
  espece("thon", "thon"),
  espece("cabillaud", "cabillaud|morue"),
  espece("merlu", "merlu"),
  espece("colin", "colin"),
  espece("lieu", "lieu (noir|jaune)"),
  espece("truite", "truite"),
  espece("sardine", "sardines?"),
  espece("maquereau", "maquereaux?"),
  espece("anchois", "anchois"),
  espece("daurade", "daurade|dorade"),
  espece("bar", "bar|loup de mer"),
  espece("sole", "soles?"),
  espece("flétan", "fletan"),
  espece("haddock", "haddock"),
  espece("hareng", "harengs?"),
  espece("lotte", "lotte"),
  espece("espadon", "espadon"),
  espece("raie", "raie"),
  espece("turbot", "turbot"),
];
const POISSON_SANS_ESPECE = motif("poissons?|filets? de poisson|poisson blanc");

const FRUITS_DE_MER: Espece[] = [
  espece("crevettes", "crevettes?|gambas|langoustines?"),
  espece("moules", "moules?"),
  espece("calamars", "calamars?|encornets?|seiches?|poulpes?|pieuvres?"),
  espece("saint-jacques", "saint jacques|noix de saint jacques|coquilles? saint jacques"),
  espece("crabe", "crabes?"),
  espece("homard", "homards?"),
  espece("huîtres", "huitres?"),
  espece("palourdes", "palourdes?|coques|praires?"),
];

/** Bouillon, fond, sauce de poisson... : ils donnent du goût sans faire de la recette un plat de viande ou de poisson. */
const AROME_ANIMAL = motif("(?:sauce|pate) (?:de |d'|aux? )?(?:poisson|crevettes?|huitres?)|nuoc mam|nam pla|dashi|bonite|katsuobushi|gelatine|presure|saindoux|suif|graisse (?:de canard|d'oie)|worcestershire");
const BOUILLON = motif("bouillon|fond|cube|jus de viande|extrait de viande");
const BOUILLON_VEGETAL = /legume|vegetal|champignon|algue|kombu|shiitake|artichaut|tarte/;
/** "Steak de soja", "saucisse végétale" : le mot de viande ne désigne pas de la viande. */
const SUBSTITUT_VEGETAL = /soja|vegetal|vegetarien|seitan|tofu|quorn/;

const LAIT_OEUF_MIEL = motif(
  "lait|beurre|creme|fromage|yaourts?|yogourts?|oeufs?|jaunes? d'oeuf|blancs? d'oeuf|miel|mayonnaise|parmesan|mozzarella|feta|ricotta|mascarpone|gruyere|emmental|comte|cheddar|chevre|brie|camembert|roquefort|gorgonzola|burrata|paneer|ghee|lactose|chantilly|skyr|fromage blanc|petits? suisses?",
);
const VEGETAL_LAITIER = /(lait|beurre|creme|fromage|yaourt|yogourt) (de |d')?(coco|amande|soja|avoine|riz|noisette|cajou|cacahuete|arachide|sesame|noix|vegetal)|(beurre|creme|lait) vegetal|beurre (de )?(karite|cacao)/;

type Indice = [poids: number, source: string];
const ORIGINES: Record<string, Indice[]> = {
  asie: [
    [
      2,
      "gochujang|gochugaru|kimchi|nuoc mam|nam pla|mirin|dashi|miso|wasabi|nori|sriracha|sambal|hoisin|teriyaki|panko|edamame|shiitake|galanga|citronnelle|kaffir|yuzu|pak choi|bok choy|tamarin|pate de curry (?:rouge|vert|jaune)|cinq epices|5 epices|sauce (?:de )?poisson|sauce (?:d')?huitres?|nouilles (?:de riz|udon|soba|ramen)|udon|soba|ramen|vermicelles? de riz|riz gluant|vinaigre de riz|gyoza|tempura",
    ],
    [1, "sauce soja|soja|huile de sesame|graines? de sesame|sesame|gingembre|lait de coco|tofu|nouilles|vermicelles|algues?|sake|pate de piment"],
  ],
  inde: [
    [2, "garam masala|masala|tandoori|tikka|paneer|ghee|naan|chapati|biryani|dal|dhal|tadka|amchur|asafoetida|kasuri methi|fenugrec"],
    [1, "curry|curcuma|cardamome|basmati|lentilles corail|graines? de moutarde|piment du kashmir|cumin"],
  ],
  italie: [
    [
      2,
      "pecorino|mascarpone|guanciale|pancetta|prosciutto|gnocchis?|risotto|arborio|burrata|polenta|gorgonzola|lasagnes?|tagliatelles?|linguine|rigatoni|fusilli|pappardelle|orecchiette|ravioli|tortellini|focaccia|ciabatta|mortadelle|nduja|amaretti|panettone|savoiardi|boudoirs?",
    ],
    [1, "parmesan|mozzarella|ricotta|basilic|origan|spaghettis?|penne|macaronis?|pates|pesto|tomates? pelees?|passata"],
  ],
  mexique: [
    [2, "tortillas?|jalapenos?|chipotle|guacamole|tomatillos?|queso|nachos?|enchiladas?|tacos?|fajitas?|burritos?|quesadillas?|piment ancho|ancho|poudre de chili|chili en poudre|mole|masa|epazote"],
    [1, "haricots rouges|avocats?|salsa|mais|cumin"],
  ],
  "moyen-orient": [
    [2, "tahini|tahin|houmous|hummus|zaatar|za'atar|sumac|labneh|halloumi|falafels?|pita|baba ganoush|taboule|kebab|shawarma|kefta|pate de sesame"],
    [1, "boulgour|pois chiches?|eau de fleur d'oranger|grenade|pistaches?|dattes?|cumin"],
  ],
  afrique: [
    [2, "ras el hanout|harissa|couscous|berbere|citrons? confits?|tajine|mafe|fufu|manioc|igname|plantains?|gombo|baobab|piri piri|peri peri|chermoula|msemen"],
    [1, "semoule|arachides?|pate d'arachide|dattes?|cumin"],
  ],
  france: [
    [2, "bouquet garni|herbes de provence|moutarde de dijon|reblochon|roquefort|camembert|comte|beaufort|cantal|munster|tomme|saint nectaire|bleu d'auvergne|foie gras|cornichons?|escargots?"],
  ],
};

/** Des mots du titre qui suffisent à nommer l'origine (un "ramen", une "lasagne"...). */
const TITRES: Record<string, string> = {
  asie: "japonais|japonaise|thai|coreen|coreenne|chinois|chinoise|vietnamien|vietnamienne|indonesien|ramen|udon|sushis?|makis?|pad thai|bibimbap|bulgogi|pho|katsu|teriyaki|gyoza|dumplings?|nems?|bo bun|tonkotsu|okonomiyaki|tempura|yakitori|donburi|japchae|kimchi|wok",
  inde: "curry|tikka|masala|biryani|dal|dhal|naan|samosas?|korma|vindaloo|butter chicken|palak|aloo|tandoori",
  italie: "pizzas?|pasta|pates|lasagnes?|risotto|gnocchis?|tiramisu|carbonara|bolognaise|pesto|ravioli|osso buco|panna cotta|bruschetta|focaccia",
  mexique: "tacos?|burritos?|fajitas?|guacamole|enchiladas?|quesadillas?|chili con carne|nachos",
  "moyen-orient": "houmous|hummus|falafels?|taboule|shawarma|kebab|baba ganoush",
  afrique: "tajine|couscous|harira|mafe|pastilla|mechoui",
  france: "gratin dauphinois|quiche|blanquette|bourguignon|cassoulet|ratatouille|pot au feu|crepes?|souffle|tarte tatin|raclette|tartiflette|croque|clafoutis|madeleines?|financiers?",
};

const ORIGINES_COMPILEES = Object.entries(ORIGINES).map(
  ([tag, indices]) => [tag, indices.map(([poids, source]) => [poids, motif(source)] as const)] as const,
);
const TITRES_COMPILES = Object.entries(TITRES).map(([tag, source]) => [tag, motif(source)] as const);
const CURRY_THAI = motif("pate de curry (?:rouge|vert|jaune)");

/** Poids total d'indices pour atteindre une origine. */
const SEUIL_ORIGINE = 3;

/**
 * Étiquettes déduites des ingrédients (et du titre pour l'origine). Une fiche
 * sans ingrédient n'en reçoit aucune : on ne devine jamais sur du vide.
 */
export function etiquettes(fiche: FicheAClasser): string[] {
  const noms = fiche.groupes.flatMap((g) => (g.ingredients ?? []).map((i) => normaliser(i.nom ?? ""))).filter(Boolean);
  if (noms.length === 0) return [];

  const tags = new Set<string>();
  let viande = false;
  let poisson = false;
  let fruitsDeMer = false;
  let doute = false;
  let laitOeuf = false;

  for (const n of noms) {
    if (AROME_ANIMAL.test(n)) {
      doute = true;
      continue;
    }
    if (BOUILLON.test(n)) {
      if (!BOUILLON_VEGETAL.test(n)) doute = true;
      continue;
    }
    if (LAIT_OEUF_MIEL.test(n) && !VEGETAL_LAITIER.test(n)) laitOeuf = true;
    if (SUBSTITUT_VEGETAL.test(n)) continue;

    for (const e of VIANDES) {
      if (e.motif.test(n)) {
        tags.add(e.tag);
        viande = true;
      }
    }
    if (VIANDE_SANS_ESPECE.test(n) && !n.includes("sans viande")) viande = true;
    for (const e of POISSONS) {
      if (e.motif.test(n)) {
        tags.add(e.tag);
        poisson = true;
      }
    }
    if (POISSON_SANS_ESPECE.test(n)) poisson = true;
    for (const e of FRUITS_DE_MER) {
      if (e.motif.test(n)) {
        tags.add(e.tag);
        fruitsDeMer = true;
      }
    }
  }

  if (viande) tags.add("viande");
  if (poisson) tags.add("poisson");
  if (fruitsDeMer) tags.add("fruits de mer");

  // Végétarien : au moins deux ingrédients, aucune chair, aucun doute caché.
  if (noms.length >= 2 && !viande && !poisson && !fruitsDeMer && !doute) {
    tags.add("végétarien");
    if (!laitOeuf) tags.add("vegan");
  }

  const titre = normaliser(fiche.titre ?? "");
  // Un "curry" dont la pâte est thaïe n'est pas indien : le titre ne tranche plus.
  const curryThai = noms.some((n) => CURRY_THAI.test(n));
  const scores = ORIGINES_COMPILEES.map(([tag, indices]) => {
    const titreAsie = TITRES_COMPILES.some(([t, m]) => t === "asie" && m.test(titre));
    const titreIndique =
      TITRES_COMPILES.some(([t, m]) => t === tag && m.test(titre)) && !(tag === "inde" && (curryThai || titreAsie));
    let score = titreIndique ? 2 : 0;
    for (const n of noms) {
      const texte = tag === "inde" ? n.replace(CURRY_THAI, " ") : n;
      for (const [poids, m] of indices) {
        if (m.test(texte)) {
          score += poids;
          break;
        }
      }
    }
    return [tag, score] as const;
  }).filter(([, score]) => score >= SEUIL_ORIGINE);
  const meilleur = Math.max(0, ...scores.map(([, s]) => s));
  const gagnantes = scores.filter(([, score]) => score * 2 >= meilleur);
  // Trop d'origines à égalité : les indices ne tranchent pas, on n'en pose aucune.
  if (gagnantes.length <= 2) for (const [tag] of gagnantes) tags.add(tag);

  return [...tags];
}
