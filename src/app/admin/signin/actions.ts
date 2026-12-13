"use server";

import { headers } from "next/headers";
import { LONGUEUR_MIN_MOT_DE_PASSE } from "~/lib/password";
import { checkRateLimit } from "~/lib/rate-limit";
import { envoyerLienMotDePasse } from "~/server/email";
import { annulerJeton, creerJeton, creerMotDePasse, IDENTIFIANT, reinitialiserMotDePasse } from "~/server/mot-de-passe";

/** Chaque action renvoie un message d'erreur, ou null si tout va bien. */
type Erreur = string | null;

async function tropDeTentatives(): Promise<boolean> {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "inconnue";
  return !checkRateLimit(`mdp:${ip}`).allowed;
}

const MESSAGE_TENTATIVES = "Trop de tentatives. Réessaie dans 15 minutes.";

async function verifierDemande(motDePasse: unknown): Promise<Erreur> {
  if (await tropDeTentatives()) return MESSAGE_TENTATIVES;
  if (typeof motDePasse !== "string" || motDePasse.length < LONGUEUR_MIN_MOT_DE_PASSE || motDePasse.length > 200) {
    return `Le mot de passe doit faire au moins ${LONGUEUR_MIN_MOT_DE_PASSE} caractères.`;
  }
  return null;
}

/** Première connexion : enregistre le mot de passe choisi. */
export async function choisirMotDePasse(identifiant: string, motDePasse: string): Promise<Erreur> {
  const probleme = await verifierDemande(motDePasse);
  if (probleme) return probleme;
  if (identifiant !== IDENTIFIANT) return "Identifiant incorrect.";
  return (await creerMotDePasse(motDePasse)) ? null : "Un mot de passe existe déjà. Recharge la page pour te connecter.";
}

/** Envoie le lien à l'adresse réglée dans l'appli, jamais à une adresse saisie sur la page. */
export async function demanderLien(): Promise<Erreur> {
  if (await tropDeTentatives()) return MESSAGE_TENTATIVES;
  const jeton = await creerJeton();
  if (!jeton) return "Un email vient déjà d’être envoyé. Regarde aussi dans les indésirables.";
  try {
    await envoyerLienMotDePasse(jeton);
    return null;
  } catch (e) {
    console.error("Envoi du lien de mot de passe impossible", e);
    await annulerJeton();
    return "L’email n’a pas pu être envoyé. Réessaie plus tard.";
  }
}

/** Page ouverte depuis l'email : enregistre le nouveau mot de passe. */
export async function changerMotDePasse(jeton: string, motDePasse: string): Promise<Erreur> {
  const probleme = await verifierDemande(motDePasse);
  if (probleme) return probleme;
  const ok = typeof jeton === "string" && jeton.length === 64 && (await reinitialiserMotDePasse(jeton, motDePasse));
  return ok ? null : "Ce lien n’est plus valable. Demande un nouvel email.";
}
