"use client";

import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { LinkButton } from "~/components/ui/link-button";
import { Button } from "~/components/ui/button";

export function SiteHeader() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-2 border-b bg-background px-4 py-3">
      <LinkButton href="/" variant="ghost" className="cursor-pointer font-semibold">
        Recueil de Recettes
      </LinkButton>
      <nav className="flex flex-wrap items-center gap-2">
        {pathname === "/" ? (
          // Déjà sur la liste : un Link vers "/" ne remonterait pas le
          // composant (même route) et laisserait la sélection en cours active.
          // Un rechargement complet garantit une remise à zéro.
          <Button
            variant="ghost"
            className="cursor-pointer"
            onClick={() => window.location.assign("/")}
          >
            Mes recettes
          </Button>
        ) : (
          <LinkButton href="/" variant="ghost" className="cursor-pointer">
            Mes recettes
          </LinkButton>
        )}
        <LinkButton href="/recettes/nouvelle" variant="default" className="cursor-pointer">
          + Nouvelle recette
        </LinkButton>
        <Button
          variant="outline"
          className="cursor-pointer"
          onClick={() => signOut({ callbackUrl: "/admin/signin" })}
        >
          Déconnexion
        </Button>
      </nav>
    </header>
  );
}
