import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { annoterMesures, quantiteEnLigne } from "~/lib/mesures";
import { normaliserEtapes, normaliserGroupes, type recettes } from "~/server/db/schema";

type Recette = typeof recettes.$inferSelect;

const MARGIN = 50;
const PAGE_WIDTH = 595.28; // A4 portrait, points
const PAGE_HEIGHT = 841.89;
const MAX_WIDTH = PAGE_WIDTH - MARGIN * 2;

function wrapText(text: string, font: { widthOfTextAtSize: (t: string, s: number) => number }, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function genererPdfRecette(recette: Recette): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  let page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - MARGIN;

  // Helvetica ne connaît que l'alphabet latin : un seul caractère coréen, japonais
  // ou emoji ferait échouer tout le PDF. On retire ceux qu'elle ne sait pas écrire.
  const caracteresConnus = new Set(fontRegular.getCharacterSet());
  function ecrivable(texte: string): string {
    return Array.from(texte.normalize("NFC"))
      .filter((c) => /\s/.test(c) || caracteresConnus.has(c.codePointAt(0)!))
      .join("")
      .replace(/\(\s*\)/g, "")
      .trim();
  }

  function newPageIfNeeded(neededHeight: number) {
    if (y - neededHeight < MARGIN) {
      page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = PAGE_HEIGHT - MARGIN;
    }
  }

  function drawLine(text: string, opts: { font?: typeof fontRegular; size?: number; gap?: number; color?: ReturnType<typeof rgb> } = {}) {
    const font = opts.font ?? fontRegular;
    const size = opts.size ?? 11;
    const gap = opts.gap ?? size + 6;
    const lines = wrapText(ecrivable(text), font, size, MAX_WIDTH);
    for (const line of lines) {
      newPageIfNeeded(gap);
      page.drawText(line, { x: MARGIN, y, size, font, color: opts.color ?? rgb(0.1, 0.08, 0.06) });
      y -= gap;
    }
  }

  drawLine(recette.titre, { font: fontBold, size: 22, gap: 32 });

  const meta = [
    recette.nombrePersonnes ? `${recette.nombrePersonnes} personnes` : null,
    recette.modeCuisson,
  ]
    .filter(Boolean)
    .join("  ·  ");
  if (meta) drawLine(meta, { size: 11, color: rgb(0.4, 0.35, 0.3) });
  if (recette.lienOrigine) {
    drawLine(`Source : ${recette.lienOrigine}`, { size: 10, color: rgb(0.4, 0.35, 0.3) });
  }
  y -= 10;

  const groupes = normaliserGroupes(recette.ingredients);
  if (groupes.some((g) => g.ingredients.length > 0)) {
    drawLine("Ingrédients", { font: fontBold, size: 14, gap: 22 });
    for (const groupe of groupes) {
      if (groupe.titre) drawLine(groupe.titre, { font: fontBold, size: 11, gap: 16 });
      for (const ing of groupe.ingredients) {
        const quantite = quantiteEnLigne(ing);
        drawLine(`•  ${annoterMesures(ing.nom ?? "")}${quantite ? ` : ${quantite}` : ""}`);
      }
    }
    y -= 10;
  }

  const etapes = normaliserEtapes(recette.etapes);
  if (etapes.length > 0) {
    drawLine("Étapes", { font: fontBold, size: 14, gap: 22 });
    for (const etape of etapes) {
      drawLine(`${etape.numero}. ${annoterMesures(etape.texte)}`, { gap: 18 });
      y -= 4;
    }
  }

  return doc.save();
}
