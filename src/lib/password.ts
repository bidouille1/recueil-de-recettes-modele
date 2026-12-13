import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

export const LONGUEUR_MIN_MOT_DE_PASSE = 12;

function deriver(motDePasse: string, sel: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(motDePasse, sel, 64, (err, cle) => (err ? reject(err) : resolve(cle))),
  );
}

/** Empreinte scrypt au format "sel:empreinte". Le mot de passe lui-même n'est jamais stocké. */
export async function hacherMotDePasse(motDePasse: string): Promise<string> {
  const sel = randomBytes(16);
  return `${sel.toString("hex")}:${(await deriver(motDePasse, sel)).toString("hex")}`;
}

export async function motDePasseValide(saisi: string, empreinte: string): Promise<boolean> {
  const [sel, attendu] = empreinte.split(":");
  if (!sel || !attendu) return false;
  return timingSafeEqual(await deriver(saisi, Buffer.from(sel, "hex")), Buffer.from(attendu, "hex"));
}
