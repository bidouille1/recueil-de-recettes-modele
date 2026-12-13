"use client";

import { useEffect } from "react";
import { LinkButton } from "~/components/ui/link-button";
import { Button } from "~/components/ui/button";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <h1 className="text-3xl font-semibold">Une erreur est survenue</h1>
      <p className="mt-3 max-w-md text-muted-foreground">
        Quelque chose s’est mal passé pendant le traitement de ta demande. Tu peux réessayer, ou
        revenir à l’accueil.
      </p>
      <div className="mt-6 flex gap-3">
        <Button onClick={() => reset()} className="cursor-pointer">
          Réessayer
        </Button>
        <LinkButton href="/" variant="outline">
          Retour à l’accueil
        </LinkButton>
      </div>
    </main>
  );
}
