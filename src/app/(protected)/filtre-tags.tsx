"use client";

import { useState } from "react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { suggererTags } from "~/lib/tags";

/** Choix des tags : liste qu’on peut réduire, et recherche par les premières lettres. */
export function FiltreTags({
  tags,
  choisis,
  nombre,
  basculer,
  vider,
  ouvertAuDepart = false,
}: {
  tags: string[];
  choisis: Set<string>;
  nombre: (tag: string) => number;
  basculer: (tag: string) => void;
  vider: () => void;
  ouvertAuDepart?: boolean;
}) {
  const [saisie, setSaisie] = useState("");
  const [ouvert, setOuvert] = useState(ouvertAuDepart);
  // Ceux qui commencent par la saisie d'abord, puis ceux qui la contiennent.
  const trouves = suggererTags(saisie, tags, [], tags.length);

  function cocher(tag: string) {
    basculer(tag);
    setSaisie("");
  }

  return (
    <div>
      <Input
        type="search"
        aria-label="Chercher un tag"
        placeholder="Chercher un tag…"
        autoComplete="off"
        value={saisie}
        onChange={(e) => {
          setSaisie(e.target.value);
          setOuvert(true);
        }}
        onKeyDown={(e) => {
          // Entrée coche le premier tag proposé.
          const premier = trouves[0];
          if (e.key === "Enter" && saisie.trim() && premier) cocher(premier);
        }}
      />
      <Button
        variant="ghost"
        className="mt-1 h-auto cursor-pointer p-0 text-muted-foreground text-xs underline"
        aria-expanded={ouvert}
        onClick={() => setOuvert((v) => !v)}
      >
        {ouvert ? "Réduire la liste" : "Voir la liste"}
      </Button>
      {ouvert && (
        <ul className="mt-1 max-h-72 overflow-y-auto rounded-lg border p-1">
          {trouves.map((t) => (
            <li key={t}>
              <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-accent">
                <Checkbox checked={choisis.has(t)} onCheckedChange={() => cocher(t)} className="cursor-pointer" />
                <span className="min-w-0 break-words">
                  {t} ({nombre(t)})
                </span>
              </label>
            </li>
          ))}
          {trouves.length === 0 && <li className="px-2 py-2 text-muted-foreground text-sm">Aucun tag trouvé</li>}
        </ul>
      )}
      {choisis.size > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {Array.from(choisis).map((t) => (
            <Badge key={t} className="cursor-pointer px-3 py-1 text-sm" onClick={() => basculer(t)}>
              {t} ✕
            </Badge>
          ))}
          <Button variant="ghost" className="h-auto cursor-pointer p-0 text-muted-foreground text-xs underline" onClick={vider}>
            Réinitialiser
          </Button>
        </div>
      )}
    </div>
  );
}
