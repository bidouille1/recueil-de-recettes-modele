"use client";

import { useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { reduirePhoto } from "~/lib/reduire-photo";

export function ImportForm() {
  const params = useSearchParams();
  const erreur = params.get("erreur");
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, setPending] = useState(false);
  const [preparation, setPreparation] = useState(false);
  const [erreurPhoto, setErreurPhoto] = useState<string | null>(null);

  async function preparerPhoto(input: HTMLInputElement) {
    const file = input.files?.[0];
    setErreurPhoto(null);
    if (!file) return;
    setPreparation(true);
    try {
      const reduite = await reduirePhoto(file);
      if (reduite !== file) {
        const transfert = new DataTransfer();
        transfert.items.add(reduite);
        input.files = transfert.files;
      }
    } catch {
      input.value = "";
      setErreurPhoto("Ce format de photo n’est pas lisible. Essaie avec une image JPG ou PNG.");
    } finally {
      setPreparation(false);
    }
  }

  return (
    <form
      ref={formRef}
      method="POST"
      action="/api/recettes/importer"
      encType="multipart/form-data"
      onSubmit={() => setPending(true)}
      className="grid gap-4"
    >
      {erreur && (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-destructive text-sm">{erreur}</p>
      )}

      <div className="grid gap-2">
        <Label htmlFor="url">Lien (Instagram, TikTok, site web...)</Label>
        <Input id="url" name="url" type="url" placeholder="https://..." />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="text">Texte ou légende collée</Label>
        <Textarea id="text" name="text" rows={6} placeholder="Colle ici le texte de la recette..." />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="photo">Photo (capture d’écran, livre de cuisine)</Label>
        <Input
          id="photo"
          name="photo"
          type="file"
          accept="image/*"
          className="cursor-pointer"
          onChange={(e) => void preparerPhoto(e.currentTarget)}
        />
        {erreurPhoto && <p className="text-destructive text-sm">{erreurPhoto}</p>}
        <p className="text-muted-foreground text-xs">
          Le texte imprimé est lu automatiquement. Une recette manuscrite est enregistrée avec sa photo, à
          compléter à la main.
        </p>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="audio">Audio ou vidéo (Reel/TikTok enregistré)</Label>
        <Input id="audio" name="audio" type="file" accept="audio/*,video/*" className="cursor-pointer" />
      </div>

      <Button type="submit" disabled={pending || preparation} className="cursor-pointer">
        {pending ? "Import et structuration en cours..." : preparation ? "Préparation de la photo..." : "Importer"}
      </Button>
    </form>
  );
}
