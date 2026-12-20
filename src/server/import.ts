import { eq } from "drizzle-orm";
import { etiquettes } from "~/lib/classement";
import { cleLien } from "~/lib/doublons";
import { DOSSIERS_DE_BASE } from "~/lib/dossiers";
import { db } from "~/server/db";
import { lireDossiersPerso } from "~/server/dossiers";
import { recettes, type GroupeIngredients } from "~/server/db/schema";
import {
  classerDossiers,
  detectSourceType,
  structurerRecette,
  verifierRecette,
  type RecetteStructuree,
} from "~/server/ai";
import { lirePhoto } from "~/server/ocr";
import { transcrireAudio } from "~/server/transcribe";
import { uploadObject } from "~/server/storage";
import { recupererPage } from "~/server/fetch-page";

async function telechargerImage(imageUrl: string): Promise<string | null> {
  try {
    const res = await fetch(imageUrl, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const contentType = res.headers.get("Content-Type") ?? "image/jpeg";
    if (!contentType.startsWith("image/")) return null;
    const buffer = Buffer.from(await res.arrayBuffer());
    const key = `recettes/illustration/${crypto.randomUUID()}`;
    await uploadObject(key, buffer, contentType);
    return key;
  } catch {
    return null;
  }
}

/**
 * Exécute un appel IA sans jamais faire échouer l'import. Quand le quota Groq
 * par minute est atteint, l'attente dépasserait les 60 s de Vercel et tout
 * serait perdu : on abandonne avant, et la fiche est créée "à compléter".
 */
async function sansEchec<T>(appel: Promise<T>, delaiMax = 22_000): Promise<T | null> {
  let minuteur: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      appel,
      new Promise<never>((_, reject) => {
        minuteur = setTimeout(() => reject(new Error("Délai dépassé")), delaiMax);
      }),
    ]);
  } catch (e) {
    console.error("Appel IA abandonné pendant l'import", e);
    return null;
  } finally {
    clearTimeout(minuteur);
  }
}

/** Temps au-delà duquel on ne lance plus d'appel IA : Vercel coupe tout à 60 s. */
const BUDGET_MS = 52_000;

/** Seconde lecture d'une fiche. Si elle échoue, la fiche est gardée telle quelle et `relue` vaut false. */
async function relireFiche(texte: string, fiche: RecetteStructuree, debut: number) {
  const reste = debut + BUDGET_MS - Date.now();
  const relue = reste > 3_000 ? await sansEchec(verifierRecette(texte, fiche), Math.min(22_000, reste)) : null;
  return { fiche: relue ?? fiche, relue: relue !== null };
}

/**
 * Dossier de la recette (Entrée, Plat, Dessert...). Jamais bloquant : sans
 * réponse sûre, ou s'il ne reste pas assez de temps, la fiche n'a pas de dossier.
 */
export async function choisirDossier(
  titre: string,
  groupes: GroupeIngredients[],
  debut: number,
): Promise<string | null> {
  const reste = debut + BUDGET_MS - Date.now();
  if (reste < 4_000) return null;
  const dossiers = [...DOSSIERS_DE_BASE, ...(await sansEchec(lireDossiersPerso(), 3_000) ?? [])];
  const ingredients = groupes.flatMap((g) => g.ingredients.map((i) => i.nom));
  const res = await sansEchec(classerDossiers([{ id: "nouvelle", titre, ingredients }], dossiers), Math.min(8_000, reste));
  return res?.get("nouvelle") ?? null;
}

/** Relit la source (photo ou lien) d'une recette. Renvoie null si elle ne contient pas de recette exploitable. */
export async function relireSource(recette: {
  photoSourceUrl: string | null;
  lienOrigine: string | null;
}): Promise<{ structuree: RecetteStructuree | null; manuscrit: boolean; relue: boolean }> {
  const debut = Date.now();
  let texte = "";
  let manuscrit = false;
  if (recette.photoSourceUrl) {
    ({ texte, manuscrit } = await lirePhoto(recette.photoSourceUrl));
  } else if (recette.lienOrigine) {
    const page = await recupererPage(recette.lienOrigine);
    texte = detectSourceType(recette.lienOrigine) === "site_web" ? page.texte : (page.description ?? "");
  }
  if (texte.trim().length < 30) return { structuree: null, manuscrit, relue: false };
  const structuree = await structurerRecette(texte);
  const { fiche, relue } = await relireFiche(texte, structuree, debut);
  const vide = fiche.groupes.length === 0 && fiche.etapes.length === 0;
  return { structuree: vide ? null : fiche, manuscrit, relue };
}

/** Recette déjà enregistrée avec ce lien, en préférant une fiche remplie à une fiche vide. */
async function trouverParLien(userId: string, url: string) {
  const cle = cleLien(url);
  if (!cle) return null;
  const rows = await db.query.recettes.findMany({ where: eq(recettes.userId, userId) });
  const memes = rows.filter((r) => cleLien(r.lienOrigine) === cle);
  return memes.find((r) => r.ingredients.length > 0 || r.etapes.length > 0) ?? memes[0] ?? null;
}

/** Crée la recette, ou complète la fiche vide déjà enregistrée avec le même lien. */
async function enregistrer(
  valeurs: typeof recettes.$inferInsert,
  ficheVide: typeof recettes.$inferSelect | null,
): Promise<typeof recettes.$inferSelect> {
  const [ligne] = ficheVide
    ? await db
        .update(recettes)
        .set({
          ...valeurs,
          titre: valeurs.ingredients?.length || valeurs.etapes?.length ? valeurs.titre : ficheVide.titre,
          photoSourceUrl: ficheVide.photoSourceUrl ?? valeurs.photoSourceUrl,
          tags: [...new Set([...ficheVide.tags.filter((t) => t !== "à compléter"), ...(valeurs.tags ?? [])])],
          dossier: ficheVide.dossier ?? valeurs.dossier ?? null,
          photoIllustrationUrl: ficheVide.photoIllustrationUrl ?? valeurs.photoIllustrationUrl,
        })
        .where(eq(recettes.id, ficheVide.id))
        .returning()
    : await db.insert(recettes).values(valeurs).returning();
  if (!ligne) throw new Error("Échec de la création de la recette.");
  return ligne;
}

export async function importerRecette(opts: {
  userId: string;
  titre?: string | null;
  texte?: string | null;
  url?: string | null;
  photo?: { buffer: Buffer; contentType: string; filename: string } | null;
  audio?: { buffer: Buffer; filename: string } | null;
}) {
  const debut = Date.now();

  // Même lien déjà enregistré : on rouvre la fiche au lieu de créer un doublon.
  // Avec une photo ou un fichier audio, le contenu est nouveau : on importe.
  const existante = opts.url && !opts.photo && !opts.audio ? await trouverParLien(opts.userId, opts.url) : null;
  if (existante && (existante.ingredients.length > 0 || existante.etapes.length > 0)) {
    return { recette: existante, dejaPresente: true };
  }

  // Contenu réellement descriptif (hors URL nue) — sert à décider si l'IA a
  // de quoi travailler, ou si elle inventerait faute de matière (Instagram/
  // TikTok ne transmettent souvent que le lien, sans légende).
  const morceauxUtiles: string[] = [];
  if (opts.titre) morceauxUtiles.push(opts.titre);
  if (opts.texte) morceauxUtiles.push(opts.texte);

  let photoSourceKey: string | null = null;
  let manuscrit = false;
  if (opts.photo) {
    photoSourceKey = `recettes/source/${crypto.randomUUID()}`;
    await uploadObject(photoSourceKey, opts.photo.buffer, opts.photo.contentType);
    const lecture = await sansEchec(lirePhoto(photoSourceKey));
    manuscrit = lecture?.manuscrit ?? false;
    if (lecture?.texte) morceauxUtiles.push(lecture.texte);
  }

  if (opts.audio) {
    const transcription = await transcrireAudio(opts.audio.buffer, opts.audio.filename);
    if (transcription.trim()) morceauxUtiles.push(transcription);
  }

  if (!opts.titre && !opts.texte && !opts.photo && !opts.audio && !opts.url) {
    throw new Error("Aucun contenu à importer (ni lien, ni texte, ni photo, ni audio).");
  }

  const sourceType = opts.photo ? "photo" : detectSourceType(opts.url ?? null);

  // Aller chercher le contenu de la page (légende + photo de prévisualisation)
  // que l'utilisateur a lui-même choisi de partager — y compris pour
  // Instagram/Facebook/TikTok (décision explicite du 2026-06-21, voir
  // cahier-des-charges.md §2.1). Pour les réseaux sociaux, la légende
  // (og:description) est préférée au texte brut de la page (surtout JS, peu
  // exploitable) ; best-effort, ces plateformes bloquent parfois l'accès.
  let photoIllustrationKey = photoSourceKey;
  if (opts.url) {
    const { texte: pageTexte, description, imageUrl } = await recupererPage(opts.url);
    const contenuPage = sourceType === "site_web" ? pageTexte : description;
    if (contenuPage) morceauxUtiles.push(contenuPage);
    if (imageUrl && !photoIllustrationKey) {
      photoIllustrationKey = await telechargerImage(imageUrl);
    }
  }

  const contenuUtile = morceauxUtiles.join("\n\n").trim();
  // Seuil arbitraire mais sûr : en dessous, il n'y a pas assez de matière
  // pour qu'une IA structure quoi que ce soit sans inventer.

  if (contenuUtile.length < 30) {
    const recette = await enregistrer(
      {
        userId: opts.userId,
        titre: opts.titre ?? "Recette à compléter",
        ingredients: [],
        etapes: [],
        nombrePersonnes: null,
        modeCuisson: null,
        lienOrigine: opts.url ?? null,
        tags: manuscrit ? ["à compléter", "manuscrit", "à tester"] : ["à compléter", "à tester"],
        dossier: null,
        photoSourceUrl: photoSourceKey,
        photoIllustrationUrl: photoIllustrationKey,
        sourceType,
      },
      existante,
    );
    return { recette, dejaPresente: false };
  }

  const texteBrut = [contenuUtile, opts.url].filter(Boolean).join("\n\n");
  const premiere: RecetteStructuree = (await sansEchec(structurerRecette(texteBrut))) ?? {
    titre: opts.titre ?? "Recette à compléter",
    groupes: [],
    etapes: [],
    nombrePersonnes: null,
    modeCuisson: null,
  };
  // Le dossier est choisi PENDANT la relecture, pas après : quand la lecture d'une photo a pris
  // presque tout le temps, il ne restait plus rien pour lui et la fiche arrivait sans dossier.
  const titrePremier = premiere.titre?.trim() ? premiere.titre : opts.titre ?? "Recette sans titre";
  const dossierPendant = premiere.groupes.length > 0 ? choisirDossier(titrePremier, premiere.groupes, debut) : null;
  // Même une fiche vide est relue : la première lecture écarte parfois à tort une vraie recette.
  const { fiche: structuree, relue } = await relireFiche(texteBrut, premiere, debut);
  // Le contenu reçu était assez long pour tenter l'IA, mais elle a quand même
  // jugé qu'il ne décrivait pas une vraie recette (cas fréquent avec
  // Instagram : la légende ne contient pas la recette, juste une description).
  const aRefuse = structuree.groupes.length === 0 && structuree.etapes.length === 0;
  const titre = structuree.titre?.trim() ? structuree.titre : opts.titre ?? "Recette sans titre";
  // Classement d'après les ingrédients : viande, poisson, régime, origine, puis dossier.
  const tagsClasses = aRefuse ? [] : etiquettes({ titre, groupes: structuree.groupes });
  // Fiche remplie seulement à la relecture : le dossier se choisit maintenant, s'il reste du temps.
  const dossier = aRefuse
    ? null
    : ((dossierPendant ? await dossierPendant : null) ?? (await choisirDossier(titre, structuree.groupes, debut)));

  const recette = await enregistrer(
    {
      userId: opts.userId,
      titre,
      ingredients: structuree.groupes,
      etapes: structuree.etapes,
      nombrePersonnes: structuree.nombrePersonnes,
      modeCuisson: structuree.modeCuisson,
      lienOrigine: opts.url ?? null,
      tags: aRefuse
        ? ["à compléter", "à tester"]
        : [...(relue ? ["à tester"] : ["à vérifier", "à tester"]), ...tagsClasses],
      dossier,
      photoSourceUrl: photoSourceKey,
      photoIllustrationUrl: photoIllustrationKey,
      sourceType,
    },
    existante,
  );
  return { recette, dejaPresente: false };
}
