import { createHash, randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { env } from "~/env";
import { hacherMotDePasse } from "~/lib/password";
import { db } from "~/server/db";
import { reglages } from "~/server/db/schema";

export const IDENTIFIANT = env.ADMIN_USERNAME;
const CLE = "mot_de_passe";
const CLE_LIEN = "lien_mot_de_passe";
const DUREE_LIEN_MS = 30 * 60 * 1000;
const DELAI_ENTRE_ENVOIS_MS = 2 * 60 * 1000;

async function lireReglage(cle: string): Promise<string | null> {
  const [ligne] = await db.select().from(reglages).where(eq(reglages.cle, cle));
  return ligne?.valeur ?? null;
}

export const lireEmpreinte = () => lireReglage(CLE);

/** Change à chaque nouveau mot de passe : les anciennes connexions ne sont alors plus valables. */
export function versionAcces(empreinte: string): string {
  return empreinte.split(":")[0]!;
}

/** Enregistre le tout premier mot de passe. Renvoie false s'il en existe déjà un : il n'est jamais remplacé ici. */
export async function creerMotDePasse(motDePasse: string): Promise<boolean> {
  const lignes = await db
    .insert(reglages)
    .values({ cle: CLE, valeur: await hacherMotDePasse(motDePasse) })
    .onConflictDoNothing()
    .returning();
  return lignes.length > 0;
}

type Lien = { empreinte: string; creeLe: number };

// Le jeton est long et aléatoire : une empreinte simple suffit, et la base ne contient jamais le lien utilisable.
const empreinteJeton = (jeton: string) => createHash("sha256").update(jeton).digest("hex");

/** Prépare un lien à usage unique, valable 30 minutes. Renvoie null si un lien vient déjà d'être envoyé. */
export async function creerJeton(): Promise<string | null> {
  const ancien = await lireReglage(CLE_LIEN);
  if (ancien && Date.now() - (JSON.parse(ancien) as Lien).creeLe < DELAI_ENTRE_ENVOIS_MS) return null;
  const jeton = randomBytes(32).toString("hex");
  const valeur = JSON.stringify({ empreinte: empreinteJeton(jeton), creeLe: Date.now() } satisfies Lien);
  await db.insert(reglages).values({ cle: CLE_LIEN, valeur }).onConflictDoUpdate({ target: reglages.cle, set: { valeur } });
  return jeton;
}

/** Permet de redemander un lien tout de suite quand l'envoi de l'email a échoué. */
export async function annulerJeton(): Promise<void> {
  await db.delete(reglages).where(eq(reglages.cle, CLE_LIEN));
}

/** Remplace le mot de passe si le lien est valable. Le lien est supprimé d'abord : il ne sert qu'une fois. */
export async function reinitialiserMotDePasse(jeton: string, motDePasse: string): Promise<boolean> {
  const brut = await lireReglage(CLE_LIEN);
  if (!brut) return false;
  const lien = JSON.parse(brut) as Lien;
  if (lien.empreinte !== empreinteJeton(jeton) || Date.now() - lien.creeLe > DUREE_LIEN_MS) return false;
  const valeur = await hacherMotDePasse(motDePasse);
  const consomme = await db
    .delete(reglages)
    .where(and(eq(reglages.cle, CLE_LIEN), eq(reglages.valeur, brut)))
    .returning();
  if (consomme.length === 0) return false;
  await db.insert(reglages).values({ cle: CLE, valeur }).onConflictDoUpdate({ target: reglages.cle, set: { valeur } });
  return true;
}
