import { Suspense } from "react";
import { ImportForm } from "./import-form";
import { LinkButton } from "~/components/ui/link-button";

export default function NouvelleRecettePage() {
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <LinkButton href="/" variant="ghost" className="mb-4 cursor-pointer">
        ← Retour à mes recettes
      </LinkButton>
      <h1 className="mb-4 text-2xl font-semibold">Importer une recette</h1>
      <p className="mb-6 text-muted-foreground text-sm">
        Colle le lien ou la légende d’une recette partagée, ou ajoute une photo (capture d’écran,
        livre de cuisine) ou un fichier audio/vidéo. L’IA structure automatiquement le tout.
      </p>
      <Suspense fallback={null}>
        <ImportForm />
      </Suspense>
    </main>
  );
}
