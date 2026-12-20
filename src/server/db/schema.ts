import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgTableCreator, text, timestamp } from "drizzle-orm/pg-core";
import type { NoteSante } from "~/lib/nutrition";

/**
 * Multi-project schema prefix — every table name is automatically prefixed
 * with the project name to allow sharing a Neon DB across projects.
 * @see https://orm.drizzle.team/docs/goodies#multi-project-schema
 */
export const createTable = pgTableCreator((name) => `recueil-de-recettes_${name}`);

/** Réglages de l'appli, une ligne par clé (ex : empreinte du mot de passe). */
export const reglages = createTable("reglage", {
  cle: text("cle").primaryKey(),
  valeur: text("valeur").notNull(),
});

// ─── Recettes ───────────────────────────────────────────────────────────
export type Ingredient = {
  nom: string;
  quantiteMetrique: string | null;
  uniteMetrique: string | null;
};

export type GroupeIngredients = {
  titre: string | null;
  ingredients: Ingredient[];
};

/** Migre les anciennes recettes (Ingredient[] plat) vers GroupeIngredients[]. */
export function normaliserGroupes(raw: unknown): GroupeIngredients[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const first = raw[0] as Record<string, unknown>;
  if (Array.isArray(first.ingredients)) return raw as GroupeIngredients[];
  return [{ titre: null, ingredients: raw as Ingredient[] }];
}

export type Etape = {
  numero: number;
  texte: string;
};

/** L'IA a parfois nommé le champ "texto" en lisant une source en espagnol. */
export function normaliserEtapes(raw: unknown): Etape[] {
  if (!Array.isArray(raw)) return [];
  return (raw as { texte?: string | null; texto?: string | null }[])
    .map((e) => (e.texte ?? e.texto ?? "").trim())
    .filter(Boolean)
    .map((texte, i) => ({ numero: i + 1, texte }));
}

export const sourceTypeValues = [
  "instagram",
  "facebook",
  "tiktok",
  "site_web",
  "photo",
] as const;
export type SourceType = (typeof sourceTypeValues)[number];

export const recettes = createTable(
  "recette",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // Toujours OWNER_USER_ID (~/server/owner).
    userId: text("user_id").notNull(),
    titre: text("titre").notNull(),
    ingredients: jsonb("ingredients").$type<GroupeIngredients[]>().notNull().default([]),
    etapes: jsonb("etapes").$type<Etape[]>().notNull().default([]),
    nombrePersonnes: integer("nombre_personnes"),
    modeCuisson: text("mode_cuisson"),
    /** Note santé de A à E, calculée à l'ouverture de la fiche. */
    nutrition: jsonb("nutrition").$type<NoteSante>(),
    lienOrigine: text("lien_origine"),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    dossier: text("dossier"),
    note: integer("note"),
    photoSourceUrl: text("photo_source_url"),
    photoIllustrationUrl: text("photo_illustration_url"),
    pdfUrl: text("pdf_url"),
    sourceType: text("source_type").$type<SourceType>().notNull(),
    dateCreation: timestamp("date_creation", { mode: "date", withTimezone: true })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (recette) => ({
    userIdIdx: index("recette_user_id_idx").on(recette.userId),
  }),
);
