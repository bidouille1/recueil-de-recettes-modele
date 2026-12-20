import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { deleteObject } from "~/server/storage";
import {
  recettes,
  sourceTypeValues,
  normaliserEtapes,
  normaliserGroupes,
  type Etape,
  type GroupeIngredients,
} from "~/server/db/schema";
import { trouverDoublons } from "~/lib/doublons";
import { cleTag } from "~/lib/tags";
import {
  DOSSIERS_DE_BASE,
  LONGUEUR_MAX_DOSSIER,
  SANS_DOSSIER,
  SEPARATEUR_DOSSIER,
  cheminsAvecParents,
  estDans,
} from "~/lib/dossiers";
import {
  enregistrerDossiersPerso,
  enregistrerOrdreDossiers,
  lireDossiersPerso,
  lireOrdreDossiers,
} from "~/server/dossiers";
import { relireSource } from "~/server/import";
import { calculerNote } from "~/server/nutrition";
import { avecTagDeNote, signatureIngredients } from "~/lib/nutrition";
import { structurerRecette } from "~/server/ai";
import { OWNER_USER_ID } from "~/server/owner";

const ingredientSchema = z.object({
  nom: z.string(),
  quantiteMetrique: z.string().nullable(),
  uniteMetrique: z.string().nullable(),
});

const groupeSchema = z.object({
  titre: z.string().nullable(),
  ingredients: z.array(ingredientSchema),
});

const etapeSchema = z.object({
  numero: z.number(),
  texte: z.string(),
});

function normaliser<T extends { ingredients: unknown; etapes: unknown }>(
  r: T,
): Omit<T, "ingredients" | "etapes"> & { ingredients: GroupeIngredients[]; etapes: Etape[] } {
  return {
    ...r,
    ingredients: normaliserGroupes(r.ingredients).map((g) => ({
      ...g,
      ingredients: g.ingredients.map((ing) => ({ ...ing, nom: ing.nom ?? "" })),
    })),
    etapes: normaliserEtapes(r.etapes),
  };
}

function currentUserId() {
  return OWNER_USER_ID;
}

export const recettesRouter = createTRPCRouter({
  list: protectedProcedure
    .input(
      z
        .object({
          search: z.string().optional(),
          tags: z.array(z.string()).optional(),
          dossier: z.string().optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const userId = currentUserId();
      const rows = await ctx.db.query.recettes.findMany({
        where: eq(recettes.userId, userId),
        orderBy: [desc(recettes.dateCreation)],
      });
      return rows.map(normaliser).filter((r) => {
        if (input?.search) {
          const q = input.search.toLowerCase();
          const matchTitre = r.titre.toLowerCase().includes(q);
          const matchIngredient = r.ingredients.some((g) =>
            g.ingredients.some((ing) => ing.nom.toLowerCase().includes(q)),
          );
          if (!matchTitre && !matchIngredient) return false;
        }
        if (input?.tags?.length && !input.tags.every((t) => r.tags.includes(t))) return false;
        if (input?.dossier === SANS_DOSSIER) {
          if (r.dossier) return false;
        } else if (input?.dossier && !estDans(r.dossier, input.dossier)) return false;
        return true;
      });
    }),

  /** Dossiers de base, puis ceux créés à la main, puis ceux déjà portés par une recette. */
  dossiers: protectedProcedure.query(async ({ ctx }) => {
    const utilises = await ctx.db
      .selectDistinct({ dossier: recettes.dossier })
      .from(recettes)
      .where(eq(recettes.userId, currentUserId()));
    const autres = new Set<string>(
      [...(await lireDossiersPerso()), ...utilises.flatMap((u) => (u.dossier ? [u.dossier] : []))].flatMap(
        cheminsAvecParents,
      ),
    );
    for (const d of DOSSIERS_DE_BASE) autres.delete(d);
    const tous = [...DOSSIERS_DE_BASE, ...[...autres].sort((a, b) => a.localeCompare(b, "fr"))];
    // Les dossiers de premier niveau suivent l'ordre choisi, puis l'ordre par défaut.
    const ordre = await lireOrdreDossiers();
    const rang = (chemin: string) => {
      const racine = chemin.split(SEPARATEUR_DOSSIER)[0] ?? chemin;
      const i = ordre.indexOf(racine);
      return i < 0 ? ordre.length + tous.indexOf(racine) : i;
    };
    return [...tous].sort((a, b) => rang(a) - rang(b));
  }),

  /** Tous les tags déjà utilisés, du plus fréquent au plus rare. */
  tagsExistants: protectedProcedure.query(async ({ ctx }) => {
    const lignes = await ctx.db
      .select({ tags: recettes.tags })
      .from(recettes)
      .where(eq(recettes.userId, currentUserId()));
    const compte = new Map<string, number>();
    for (const l of lignes) for (const t of l.tags) compte.set(t, (compte.get(t) ?? 0) + 1);
    return [...compte.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr")).map(([t]) => t);
  }),

  /** Décale un dossier de premier niveau d'un cran vers le début (-1) ou la fin (1). */
  deplacerDossier: protectedProcedure
    .input(z.object({ nom: z.string().min(1), sens: z.union([z.literal(-1), z.literal(1)]) }))
    .mutation(async ({ input }) => {
      const perso = await lireDossiersPerso();
      const ordre = await lireOrdreDossiers();
      const racines = [...new Set([...DOSSIERS_DE_BASE, ...perso.map((d) => d.split(SEPARATEUR_DOSSIER)[0] ?? d)])];
      const courant = [...ordre.filter((d) => racines.includes(d)), ...racines.filter((d) => !ordre.includes(d))];
      const i = courant.indexOf(input.nom);
      const j = i + input.sens;
      if (i < 0 || j < 0 || j >= courant.length) return;
      [courant[i], courant[j]] = [courant[j]!, courant[i]!];
      await enregistrerOrdreDossiers(courant);
    }),

  /** Crée un dossier, ou un sous-dossier quand `parent` est donné. */
  creerDossier: protectedProcedure
    .input(
      z.object({
        nom: z
          .string()
          .trim()
          .min(1)
          .max(LONGUEUR_MAX_DOSSIER)
          .refine((n) => !n.includes(SEPARATEUR_DOSSIER), "Le nom ne peut pas contenir « / »."),
        parent: z.string().optional(),
      }),
    )
    .mutation(async ({ input }) => {
      const perso = await lireDossiersPerso();
      const chemin = input.parent ? `${input.parent}${SEPARATEUR_DOSSIER}${input.nom}` : input.nom;
      const existe = [...DOSSIERS_DE_BASE, ...perso].some((d) => cleTag(d) === cleTag(chemin));
      if (existe) throw new TRPCError({ code: "CONFLICT", message: "Ce dossier existe déjà." });
      await enregistrerDossiersPerso([...perso, chemin]);
      return { nom: input.nom, chemin };
    }),

  /**
   * Supprime un dossier (et ses sous-dossiers). Les recettes ne sont jamais
   * supprimées : elles se retrouvent simplement sans dossier.
   */
  supprimerDossier: protectedProcedure
    .input(z.object({ chemin: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      if ((DOSSIERS_DE_BASE as readonly string[]).includes(input.chemin)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Ce dossier de base ne peut pas être supprimé." });
      }
      const perso = await lireDossiersPerso();
      await enregistrerDossiersPerso(perso.filter((d) => !estDans(d, input.chemin)));
      const concernees = await ctx.db.query.recettes.findMany({
        where: eq(recettes.userId, currentUserId()),
        columns: { id: true, dossier: true },
      });
      const ids = concernees.filter((r) => estDans(r.dossier, input.chemin)).map((r) => r.id);
      if (ids.length > 0) {
        await ctx.db
          .update(recettes)
          .set({ dossier: null })
          .where(and(eq(recettes.userId, currentUserId()), inArray(recettes.id, ids)));
      }
      return { recettesLiberees: ids.length };
    }),

  get: protectedProcedure.input(z.object({ id: z.string() })).query(async ({ ctx, input }) => {
    const userId = currentUserId();
    const recette = await ctx.db.query.recettes.findFirst({
      where: and(eq(recettes.id, input.id), eq(recettes.userId, userId)),
    });
    if (!recette) throw new TRPCError({ code: "NOT_FOUND" });
    return normaliser(recette);
  }),

  /** Calcule la note santé, la garde sur la fiche et pose le tag correspondant. */
  calculerNote: protectedProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const cible = and(eq(recettes.id, input.id), eq(recettes.userId, currentUserId()));
    const recette = await ctx.db.query.recettes.findFirst({ where: cible });
    if (!recette) throw new TRPCError({ code: "NOT_FOUND" });
    const groupes = normaliserGroupes(recette.ingredients);
    // Note déjà à jour : on ne refait que le tag, sans redemander l'IA.
    const aJour = recette.nutrition?.version === 2 && recette.nutrition.signature === signatureIngredients(groupes);
    const nutrition = aJour ? recette.nutrition! : await calculerNote(groupes);
    // Tags relus après le calcul, qui peut durer : un tag ajouté entre-temps est gardé.
    const actuelle = await ctx.db.query.recettes.findFirst({ where: cible, columns: { tags: true } });
    if (!actuelle) return;
    await ctx.db
      .update(recettes)
      .set({ nutrition, tags: avecTagDeNote(actuelle.tags, nutrition.lettre) })
      .where(cible);
  }),

  /** Autres recettes avec le même lien ou le même titre. */
  doublons: protectedProcedure.input(z.object({ id: z.string() })).query(async ({ ctx, input }) => {
    const rows = await ctx.db
      .select({ id: recettes.id, titre: recettes.titre, lienOrigine: recettes.lienOrigine })
      .from(recettes)
      .where(eq(recettes.userId, currentUserId()));
    return trouverDoublons(rows).get(input.id) ?? [];
  }),

  create: protectedProcedure
    .input(
      z.object({
        titre: z.string().min(1),
        ingredients: z.array(groupeSchema).default([]),
        etapes: z.array(etapeSchema).default([]),
        nombrePersonnes: z.number().int().positive().nullable().optional(),
        modeCuisson: z.string().nullable().optional(),
        lienOrigine: z.string().nullable().optional(),
        tags: z.array(z.string()).default([]),
        dossier: z.string().nullable().optional(),
        photoSourceUrl: z.string().nullable().optional(),
        photoIllustrationUrl: z.string().nullable().optional(),
        sourceType: z.enum(sourceTypeValues),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const userId = currentUserId();
      const [created] = await ctx.db
        .insert(recettes)
        .values({ ...input, userId })
        .returning();
      return created;
    }),

  /** Relit la photo ou le lien d'origine. Une fiche déjà remplie n'est remplacée que si l'utilisateur l'a demandé. */
  relire: protectedProcedure.input(z.object({ id: z.string(), remplacer: z.boolean().default(false) })).mutation(async ({ ctx, input }) => {
    const filtre = and(eq(recettes.id, input.id), eq(recettes.userId, currentUserId()));
    const recette = await ctx.db.query.recettes.findFirst({ where: filtre });
    if (!recette) throw new TRPCError({ code: "NOT_FOUND" });
    const remplie = recette.ingredients.length > 0 || recette.etapes.length > 0;
    if (remplie && !input.remplacer) throw new TRPCError({ code: "CONFLICT" });
    const { structuree, manuscrit, relue } = await relireSource(recette);
    // Une relecture moins complète que la fiche (légende modifiée, accès bloqué) ne doit rien effacer.
    const perdrait =
      remplie &&
      ((recette.etapes.length > 0 && !structuree?.etapes.length) ||
        (recette.ingredients.length > 0 && !structuree?.groupes.length) ||
        !relue);
    if (!structuree || perdrait) return { trouve: false, manuscrit };
    await ctx.db
      .update(recettes)
      .set({
        titre: structuree.titre.trim() || recette.titre,
        ingredients: structuree.groupes,
        etapes: structuree.etapes,
        nombrePersonnes: structuree.nombrePersonnes,
        modeCuisson: structuree.modeCuisson,
        tags: [
          ...recette.tags.filter((t) => t !== "à compléter" && t !== "à vérifier"),
          ...(relue ? [] : ["à vérifier"]),
        ],
      })
      .where(filtre);
    return { trouve: true, manuscrit };
  }),

  /** Re-structure a recette from manually pasted text (used to fill in a draft created without enough content). */
  restructurer: protectedProcedure
    .input(z.object({ id: z.string(), texte: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const userId = currentUserId();
      const structuree = await structurerRecette(input.texte);
      const [updated] = await ctx.db
        .update(recettes)
        .set({
          titre: structuree.titre?.trim() || undefined,
          ingredients: structuree.groupes,
          etapes: structuree.etapes,
          nombrePersonnes: structuree.nombrePersonnes,
          modeCuisson: structuree.modeCuisson,
        })
        .where(and(eq(recettes.id, input.id), eq(recettes.userId, userId)))
        .returning();
      if (!updated) throw new TRPCError({ code: "NOT_FOUND" });
      return updated;
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        titre: z.string().min(1).optional(),
        ingredients: z.array(groupeSchema).optional(),
        etapes: z.array(etapeSchema).optional(),
        nombrePersonnes: z.number().int().positive().nullable().optional(),
        modeCuisson: z.string().nullable().optional(),
        lienOrigine: z.string().nullable().optional(),
        tags: z.array(z.string()).optional(),
        dossier: z.string().nullable().optional(),
        photoIllustrationUrl: z.string().nullable().optional(),
        note: z.number().int().min(1).max(5).nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const userId = currentUserId();
      const { id, ...changes } = input;
      const [updated] = await ctx.db
        .update(recettes)
        .set(changes)
        .where(and(eq(recettes.id, id), eq(recettes.userId, userId)))
        .returning();
      if (!updated) throw new TRPCError({ code: "NOT_FOUND" });
      return updated;
    }),

  delete: protectedProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const userId = currentUserId();
    const existing = await ctx.db.query.recettes.findFirst({
      where: and(eq(recettes.id, input.id), eq(recettes.userId, userId)),
    });
    if (!existing) throw new TRPCError({ code: "NOT_FOUND" });

    await Promise.all(
      [existing.photoSourceUrl, existing.photoIllustrationUrl, existing.pdfUrl]
        .filter((key): key is string => !!key)
        .map((key) => deleteObject(key)),
    );

    await ctx.db.delete(recettes).where(eq(recettes.id, input.id));
    return { success: true };
  }),
});
