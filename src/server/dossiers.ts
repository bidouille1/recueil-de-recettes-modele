import { eq } from "drizzle-orm";
import { db } from "~/server/db";
import { reglages } from "~/server/db/schema";

// Les dossiers créés par l'utilisateur sont rangés dans la table des réglages :
// un dossier vide n'a aucune recette qui le porte, il faut donc le mémoriser
// quelque part, sans toucher à la structure de la base.
const CLE = "dossiers_perso";
// Ordre choisi par l'utilisateur pour les dossiers de premier niveau.
const CLE_ORDRE = "dossiers_ordre";

export async function lireDossiersPerso(): Promise<string[]> {
  return lireListe(CLE);
}

export async function lireOrdreDossiers(): Promise<string[]> {
  return lireListe(CLE_ORDRE);
}

export async function enregistrerOrdreDossiers(ordre: string[]): Promise<void> {
  await ecrireListe(CLE_ORDRE, ordre);
}

async function lireListe(cle: string): Promise<string[]> {
  const [ligne] = await db.select().from(reglages).where(eq(reglages.cle, cle));
  if (!ligne) return [];
  try {
    const brut: unknown = JSON.parse(ligne.valeur);
    return Array.isArray(brut) ? brut.filter((d): d is string => typeof d === "string") : [];
  } catch {
    return [];
  }
}

export async function enregistrerDossiersPerso(dossiers: string[]): Promise<void> {
  await ecrireListe(CLE, dossiers);
}

async function ecrireListe(cle: string, liste: string[]): Promise<void> {
  const valeur = JSON.stringify(liste);
  await db
    .insert(reglages)
    .values({ cle, valeur })
    .onConflictDoUpdate({ target: reglages.cle, set: { valeur } });
}
