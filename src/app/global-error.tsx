"use client";

import { useEffect } from "react";

export default function GlobalError({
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
    <html lang="fr">
      <body>
        <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
          <h1 className="text-3xl font-semibold">Une erreur est survenue</h1>
          <p className="mt-3 max-w-md text-muted-foreground">
            L’application a rencontré un problème inattendu. Réessaie dans un instant.
          </p>
          <button
            onClick={() => reset()}
            className="mt-6 cursor-pointer rounded-md bg-primary px-4 py-2 text-primary-foreground"
          >
            Réessayer
          </button>
        </main>
      </body>
    </html>
  );
}
