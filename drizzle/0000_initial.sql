CREATE TABLE "recueil-de-recettes_recette" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"titre" text NOT NULL,
	"ingredients" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"etapes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"nombre_personnes" integer,
	"mode_cuisson" text,
	"lien_origine" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"dossier" text,
	"note" integer,
	"photo_source_url" text,
	"photo_illustration_url" text,
	"pdf_url" text,
	"source_type" text NOT NULL,
	"date_creation" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recueil-de-recettes_reglage" (
	"cle" text PRIMARY KEY NOT NULL,
	"valeur" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX "recette_user_id_idx" ON "recueil-de-recettes_recette" USING btree ("user_id");