import { toFile } from "openai/uploads";
import { groq } from "~/server/ai";

/** Transcrit un fichier audio ou vidéo (ex : extrait d'un Reel partagé). */
export async function transcrireAudio(buffer: Buffer, filename: string): Promise<string> {
  const transcription = await groq.audio.transcriptions.create({
    file: await toFile(buffer, filename),
    model: "whisper-large-v3-turbo",
  });
  return transcription.text;
}
