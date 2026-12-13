"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { reduirePhoto } from "~/lib/reduire-photo";
import { Button } from "~/components/ui/button";

export function PhotoUpload({
  kind,
  onUploaded,
}: {
  kind: "source" | "illustration";
  onUploaded: (key: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  async function handleFile(file: File) {
    setUploading(true);
    try {
      const form = new FormData();
      form.set("photo", await reduirePhoto(file));
      form.set("kind", kind);
      const res = await fetch("/api/photo/envoyer", { method: "POST", body: form });
      if (!res.ok) throw new Error("Upload failed");
      const { key } = (await res.json()) as { key: string };
      onUploaded(key);
      toast.success("Photo ajoutée.");
    } catch {
      toast.error("Erreur lors de l’envoi de la photo.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />
      <Button
        type="button"
        variant="outline"
        disabled={uploading}
        className="cursor-pointer"
        onClick={() => inputRef.current?.click()}
      >
        {uploading ? "Envoi..." : kind === "source" ? "Ajouter la photo source" : "Ajouter une photo du plat"}
      </Button>
    </div>
  );
}
