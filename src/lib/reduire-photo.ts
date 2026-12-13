const COTE_MAX = 2400;
const POIDS_MAX = 2_000_000;

/** Réduit une photo trop lourde : Vercel refuse tout envoi de plus de 4,5 Mo. */
export async function reduirePhoto(file: File): Promise<File> {
  if (file.size <= POIDS_MAX && /^image\/(?:jpeg|png|webp)$/.test(file.type)) return file;
  const image = await createImageBitmap(file);
  const echelle = Math.min(1, COTE_MAX / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * echelle);
  canvas.height = Math.round(image.height * echelle);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!blob) throw new Error("Conversion impossible");
  return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
}
