import { groq } from "~/server/ai";
import { getSignedDownloadUrl } from "~/server/storage";

const MODELE_VISION = "qwen/qwen3.8-27b";

const PROMPT = `Transcris fidèlement et intégralement le texte visible sur cette image de recette, dans l'ordre de lecture (titre, nombre de parts, ingrédients, étapes), sans rien inventer, corriger ni commenter. Recopie chaque quantité avec une attention particulière. Écris [illisible] pour tout mot que tu ne déchiffres pas avec certitude.
La toute première ligne de ta réponse doit être MANUSCRIT si la recette est écrite à la main, sinon IMPRIME.`;

/**
 * Lit le texte d'une photo déjà stockée sur R2. Sur l'écriture manuscrite, le
 * modèle invente une recette plausible au lieu de signaler qu'il ne sait pas
 * lire : son texte est donc jeté et `manuscrit` vaut true.
 */
export async function lirePhoto(key: string): Promise<{ texte: string; manuscrit: boolean }> {
  const url = await getSignedDownloadUrl(key, 300);
  const completion = await groq.chat.completions.create(
    {
      model: MODELE_VISION,
      temperature: 0,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: PROMPT },
            { type: "image_url", image_url: { url } },
          ],
        },
      ],
    },
    { timeout: 25_000 },
  );
  const brut = (completion.choices[0]?.message.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  const [premiere = "", ...reste] = brut.split("\n");
  if (/MANUSCRIT/i.test(premiere)) return { texte: "", manuscrit: true };
  return { texte: /IMPRIM/i.test(premiere) ? reste.join("\n").trim() : brut, manuscrit: false };
}
