"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { changerMotDePasse, choisirMotDePasse, demanderLien } from "./actions";

type Mode = "connexion" | "creation" | "oubli" | "envoye" | "nouveau";

export function SignInForm({ premiereFois }: { premiereFois: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<Mode>(premiereFois ? "creation" : "connexion");
  const [username, setUsername] = useState("");
  const [jeton, setJeton] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const nouveau = mode === "creation" || mode === "nouveau";

  // Lien reçu par email. Le jeton est après le # : il n'est ni envoyé au serveur ni gardé dans ses journaux.
  useEffect(() => {
    const recu = /^#jeton=([a-f0-9]{64})$/.exec(window.location.hash)?.[1];
    if (!recu) return;
    setJeton(recu);
    setMode("nouveau");
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  function changerMode(suivant: Mode) {
    setMode(suivant);
    setErreur(null);
    setPassword("");
    setConfirmation("");
  }

  function entrer() {
    const demande = params.get("callbackUrl") ?? "/";
    // Uniquement une page de l'appli, jamais un autre site.
    router.push(/^\/(?![/\\])/.test(demande) ? demande : "/");
    router.refresh();
  }

  async function envoyer(): Promise<string | null> {
    if (mode === "oubli") {
      const probleme = await demanderLien();
      if (!probleme) changerMode("envoye");
      return probleme;
    }
    if (nouveau) {
      if (password !== confirmation) return "Les deux mots de passe ne sont pas identiques.";
      const probleme =
        mode === "creation" ? await choisirMotDePasse(username, password) : await changerMotDePasse(jeton, password);
      if (probleme) return probleme;
    }
    const res = await signIn("credentials", { username, password, redirect: false });
    if (res?.error) {
      if (nouveau) changerMode("connexion");
      return nouveau
        ? "Mot de passe enregistré. Connecte-toi avec ton identifiant."
        : "Identifiant ou mot de passe incorrect.";
    }
    entrer();
    return null;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErreur(null);
    setPending(true);
    try {
      setErreur(await envoyer());
    } catch {
      setErreur("Erreur, réessaie dans un instant.");
    } finally {
      setPending(false);
    }
  }

  if (mode === "envoye") {
    return (
      <Cadre titre="Email envoyé">
        <p className="mb-4 text-sm">
          Ouvre l’email et clique sur le lien pour choisir un nouveau mot de passe. Il est valable 30 minutes et ne sert
          qu’une fois. Pense à regarder dans les indésirables.
        </p>
        <Button variant="outline" className="w-full cursor-pointer" onClick={() => changerMode("connexion")}>
          Retour à la connexion
        </Button>
      </Cadre>
    );
  }

  return (
    <Cadre titre={mode === "oubli" ? "Mot de passe oublié" : mode === "nouveau" ? "Nouveau mot de passe" : "Mes recettes"}>
      {mode === "creation" && (
        <p className="mb-4 text-sm">Première connexion : choisis ton mot de passe, d’au moins 12 caractères.</p>
      )}
      {mode === "oubli" && (
        <p className="mb-4 text-sm">
          Un lien pour choisir un nouveau mot de passe va être envoyé à l’adresse email enregistrée dans l’appli.
        </p>
      )}
      <form onSubmit={onSubmit} className="grid gap-4">
        {mode !== "oubli" && (
          <>
            <Champ id="username" label="Identifiant" autoComplete="username" value={username} onChange={setUsername} />
            <Champ
              id="password"
              label={nouveau ? "Nouveau mot de passe (12 caractères minimum)" : "Mot de passe"}
              type="password"
              autoComplete={nouveau ? "new-password" : "current-password"}
              minLength={nouveau ? 12 : undefined}
              value={password}
              onChange={setPassword}
            />
          </>
        )}
        {nouveau && (
          <Champ
            id="confirmation"
            label="Retape le mot de passe"
            type="password"
            autoComplete="new-password"
            value={confirmation}
            onChange={setConfirmation}
          />
        )}
        {erreur && (
          <p role="alert" className="text-destructive text-sm">
            {erreur}
          </p>
        )}
        <Button type="submit" disabled={pending} className="w-full cursor-pointer">
          {pending ? "Un instant..." : mode === "oubli" ? "Envoyer l’email" : nouveau ? "Enregistrer et entrer" : "Accéder"}
        </Button>
        {mode !== "creation" && (
          <Button
            type="button"
            variant="link"
            className="cursor-pointer"
            onClick={() => changerMode(mode === "oubli" ? "connexion" : "oubli")}
          >
            {mode === "oubli" ? "Retour à la connexion" : "Mot de passe oublié ?"}
          </Button>
        )}
      </form>
    </Cadre>
  );
}

function Cadre({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{titre}</CardTitle>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </main>
  );
}

function Champ({
  label,
  onChange,
  ...props
}: {
  id: string;
  label: string;
  type?: "text" | "password";
  autoComplete: string;
  minLength?: number;
  value: string;
  onChange: (valeur: string) => void;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={props.id}>{label}</Label>
      <Input required {...props} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
