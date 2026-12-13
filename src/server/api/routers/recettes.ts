import { TRPCError } from "@trpc/server";
import { and, desc, eq } from "drizzle-orm";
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
import { relireSource } from "~/server/import";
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
        if (input?.dossier && r.dossier !== input.dossier) return false;
        return true;
      });
    }),

  get: protectedProcedure.input(z.object({ id: z.string() })).query(async ({ ctx, input }) => {
    const userId = currentUserId();
    const recette = await ctx.db.query.recettes.findFirst({
      where: and(eq(recettes.id, input.id), eq(recettes.userId, userId)),
    });
    if (!recette) throw new TRPCError({ code: "NOT_FOUND" });
    return normaliser(recette);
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
