"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";
import { api } from "~/trpc/react";
import { trouverDoublons } from "~/lib/doublons";
import { Input } from "~/components/ui/input";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "~/components/ui/accordion";

export default function HomePage() {
  const [search, setSearch] = useState("");
  const [selectedTags, setSelectedTags] = useState<Set<string>>(new Set());
  const [dossier, setDossier] = useState<string>("");
  const [selectionMode, setSelectionMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [bulkTag, setBulkTag] = useState("");
  const [doublonsSeuls, setDoublonsSeuls] = useState(false);

  const utils = api.useUtils();

  // Liste complète (non filtrée) pour construire la barre latérale des tags —
  // indépendante des filtres actifs sur la liste principale.
  const { data: toutesLesRecettes } = api.recettes.list.useQuery(
    {},
    { staleTime: 0, refetchOnMount: "always" },
  );

  const doublons = useMemo(() => trouverDoublons(toutesLesRecettes ?? []), [toutesLesRecettes]);

  const { data: recettesFiltrees, isLoading } = api.recettes.list.useQuery(
    {
      search: search || undefined,
      tags: selectedTags.size > 0 ? Array.from(selectedTags) : undefined,
      dossier: dossier || undefined,
    },
    // Toujours refaire la requête à l'arrivée sur la page : une recette
    // partagée depuis le téléphone peut avoir été créée juste avant, le cache
    // de 30s par défaut la cacherait sinon.
    { staleTime: 0, refetchOnMount: "always" },
  );

  // En mode doublons, les recettes semblables sont affichées côte à côte.
  const recettes = doublonsSeuls
    ? Array.from(doublons.keys())
        .map((id) => recettesFiltrees?.find((r) => r.id === id))
        .filter((r) => r !== undefined)
    : recettesFiltrees;

  const deleteMutation = api.recettes.delete.useMutation();
  const updateMutation = api.recettes.update.useMutation();

  const recettesParDossier = new Map<string, { id: string; titre: string }[]>();
  for (const r of toutesLesRecettes ?? []) {
    if (!r.dossier) continue;
    const liste = recettesParDossier.get(r.dossier) ?? [];
    liste.push({ id: r.id, titre: r.titre });
    recettesParDossier.set(r.dossier, liste);
  }
  const dossiersTries = Array.from(recettesParDossier.keys()).sort();

  const recettesParTag = new Map<string, { id: string; titre: string }[]>();
  for (const r of toutesLesRecettes ?? []) {
    for (const t of r.tags) {
      const liste = recettesParTag.get(t) ?? [];
      liste.push({ id: r.id, titre: r.titre });
      recettesParTag.set(t, liste);
    }
  }
  const tagsTries = Array.from(recettesParTag.keys()).sort();

  function toggleTag(t: string) {
    setSelectedTags((prev) => {
      const next = new Set(prev);
      if (next.has(t)) next.delete(t);
      else next.add(t);
      return next;
    });
  }

  function toggleSelection(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function annulerSelection() {
    setSelectionMode(false);
    setSelected(new Set());
  }

  async function supprimerSelection() {
    await Promise.all(Array.from(selected).map((id) => deleteMutation.mutateAsync({ id })));
    setDeleteOpen(false);
    annulerSelection();
    await utils.recettes.list.invalidate();
    toast.success(`${selected.size} recette(s) supprimée(s).`);
  }

  async function ajouterTagSelection() {
    const nouveauTag = bulkTag.trim();
    if (!nouveauTag) return;
    const cibles = recettes?.filter((r) => selected.has(r.id)) ?? [];
    await Promise.all(
      cibles.map((r) =>
        updateMutation.mutateAsync({
          id: r.id,
          tags: r.tags.includes(nouveauTag) ? r.tags : [...r.tags, nouveauTag],
        }),
      ),
    );
    setBulkTag("");
    annulerSelection();
    await utils.recettes.list.invalidate();
    toast.success(`Tag "${nouveauTag}" ajouté à ${cibles.length} recette(s).`);
  }

  return (
    <div className="mx-auto flex max-w-6xl gap-6 px-4 py-8">
      <aside className="hidden w-56 shrink-0 md:block">
        <h2 className="mb-2 font-semibold text-sm">Tags</h2>
        {selectedTags.size > 0 && (
          <Button
            variant="ghost"
            className="mb-2 h-auto cursor-pointer p-0 text-muted-foreground text-xs underline"
            onClick={() => setSelectedTags(new Set())}
          >
            Réinitialiser ({selectedTags.size})
          </Button>
        )}
        <Accordion className="w-full">
          {tagsTries.map((t) => (
            <AccordionItem key={t} value={t}>
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={selectedTags.has(t)}
                  onCheckedChange={() => toggleTag(t)}
                  className="cursor-pointer"
                />
                <AccordionTrigger className="flex-1 cursor-pointer py-2 text-sm">
                  {t} ({recettesParTag.get(t)?.length ?? 0})
                </AccordionTrigger>
              </div>
              <AccordionContent>
                <ul className="grid gap-1 pl-2">
                  {recettesParTag.get(t)?.map((r) => (
                    <li key={r.id}>
                      <Link
                        href={`/recettes/${r.id}`}
                        className="cursor-pointer text-muted-foreground text-sm hover:underline"
                      >
                        {r.titre}
                      </Link>
                    </li>
                  ))}
                </ul>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>

        <h2 className="mt-6 mb-2 font-semibold text-sm">Dossiers</h2>
        {dossier && (
          <Button
            variant="ghost"
            className="mb-2 h-auto cursor-pointer p-0 text-muted-foreground text-xs underline"
            onClick={() => setDossier("")}
          >
            Réinitialiser
          </Button>
        )}
        <Accordion className="w-full">
          {dossiersTries.map((d) => (
            <AccordionItem key={d} value={d}>
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={dossier === d}
                  onCheckedChange={() => setDossier(dossier === d ? "" : d)}
                  className="cursor-pointer"
                />
                <AccordionTrigger className="flex-1 cursor-pointer py-2 text-sm">
                  {d} ({recettesParDossier.get(d)?.length ?? 0})
                </AccordionTrigger>
              </div>
              <AccordionContent>
                <ul className="grid gap-1 pl-2">
                  {recettesParDossier.get(d)?.map((r) => (
                    <li key={r.id}>
                      <Link
                        href={`/recettes/${r.id}`}
                        className="cursor-pointer text-muted-foreground text-sm hover:underline"
                      >
                        {r.titre}
                      </Link>
                    </li>
                  ))}
                </ul>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </aside>

      <main className="min-w-0 flex-1">
        <div className="mb-6 grid gap-3">
          <Input
            placeholder="Rechercher par titre ou ingrédient..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Select
            value={dossier || "_all"}
            onValueChange={(v) => setDossier(!v || v === "_all" ? "" : v)}
          >
            <SelectTrigger className="cursor-pointer md:hidden">
              <SelectValue placeholder="Dossier" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="_all">Tous les dossiers</SelectItem>
              {dossiersTries.map((d) => (
                <SelectItem key={d} value={d}>
                  {d}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {selectedTags.size > 0 && (
          <div className="mb-4 flex flex-wrap gap-1 md:hidden">
            {Array.from(selectedTags).map((t) => (
              <Badge key={t} variant="secondary" className="cursor-pointer" onClick={() => toggleTag(t)}>
                {t} ✕
              </Badge>
            ))}
          </div>
        )}

        <div className="mb-4 flex items-center justify-between gap-2">
          {!selectionMode ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="cursor-pointer" onClick={() => setSelectionMode(true)}>
                Sélectionner
              </Button>
              {(doublons.size > 0 || doublonsSeuls) && (
                <Button
                  variant={doublonsSeuls ? "default" : "outline"}
                  className="cursor-pointer"
                  onClick={() => setDoublonsSeuls((v) => !v)}
                >
                  {doublonsSeuls ? "Voir toutes les recettes" : `Doublons possibles (${doublons.size})`}
                </Button>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground text-sm">{selected.size} sélectionnée(s)</span>
              <Input
                placeholder="Nouveau tag à ajouter"
                value={bulkTag}
                onChange={(e) => setBulkTag(e.target.value)}
                className="w-48"
              />
              <Button
                variant="outline"
                className="cursor-pointer"
                disabled={selected.size === 0 || !bulkTag.trim() || updateMutation.isPending}
                onClick={ajouterTagSelection}
              >
                Ajouter le tag
              </Button>
              <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
                <DialogTrigger
                  render={
                    <Button variant="destructive" disabled={selected.size === 0} className="cursor-pointer" />
                  }
                >
                  Supprimer la sélection
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Supprimer {selected.size} recette(s) ?</DialogTitle>
                  </DialogHeader>
                  <p className="text-muted-foreground text-sm">
                    Cette action est définitive et supprime aussi les photos et PDF associés.
                  </p>
                  <DialogFooter>
                    <Button variant="outline" className="cursor-pointer" onClick={() => setDeleteOpen(false)}>
                      Annuler
                    </Button>
                    <Button
                      variant="destructive"
                      className="cursor-pointer"
                      disabled={deleteMutation.isPending}
                      onClick={supprimerSelection}
                    >
                      Supprimer définitivement
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
              <Button variant="ghost" className="cursor-pointer" onClick={annulerSelection}>
                Annuler
              </Button>
            </div>
          )}
        </div>

        {isLoading && <p className="text-muted-foreground">Chargement...</p>}

        {!isLoading && recettes?.length === 0 && (
          <p className="text-muted-foreground">
            Aucune recette pour l’instant. Partage un lien depuis Instagram/TikTok ou clique sur
            « + Nouvelle recette ».
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {recettes?.map((recette) => {
            const card = (
              <Card className="h-full transition-shadow hover:shadow-md">
                <div className="relative h-40 w-full overflow-hidden rounded-t-xl bg-muted">
                  {selectionMode && (
                    <Checkbox
                      checked={selected.has(recette.id)}
                      onCheckedChange={() => toggleSelection(recette.id)}
                      className="absolute top-2 left-2 z-10 cursor-pointer bg-background"
                    />
                  )}
                  {recette.photoIllustrationUrl ? (
                    <Image
                      src={`/api/photo/${recette.id}?v=${encodeURIComponent(recette.photoIllustrationUrl)}`}
                      alt={recette.titre}
                      fill
                      unoptimized
                      className="object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-muted-foreground text-xs">
                      Aucune photo
                    </div>
                  )}
                </div>
                <CardHeader>
                  <CardTitle className="text-base">{recette.titre}</CardTitle>
                  {recette.note && (
                    <p className="text-sm text-yellow-500">{"★".repeat(recette.note)}</p>
                  )}
                </CardHeader>
                <CardContent className="flex flex-wrap gap-1">
                  {doublons.has(recette.id) && <Badge variant="destructive">Doublon possible</Badge>}
                  {recette.dossier && <Badge variant="secondary">{recette.dossier}</Badge>}
                  {recette.tags.map((t) => (
                    <Badge key={t} variant="outline">
                      {t}
                    </Badge>
                  ))}
                </CardContent>
              </Card>
            );

            return selectionMode ? (
              <button
                key={recette.id}
                type="button"
                className="cursor-pointer text-left"
                onClick={() => toggleSelection(recette.id)}
              >
                {card}
              </button>
            ) : (
              <Link key={recette.id} href={`/recettes/${recette.id}`} className="cursor-pointer">
                {card}
              </Link>
            );
          })}
        </div>
      </main>
    </div>
  );
}
