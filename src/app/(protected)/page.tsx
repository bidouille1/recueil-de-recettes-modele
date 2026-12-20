"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  Beef,
  CakeSlice,
  Croissant,
  Droplets,
  Folder,
  FolderOpen,
  FolderPlus,
  Salad,
  Trash2,
  UtensilsCrossed,
  Wine,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { api } from "~/trpc/react";
import { trouverDoublons } from "~/lib/doublons";
import { suggererTags, tagExistantOuSaisi } from "~/lib/tags";
import {
  DOSSIERS_DE_BASE,
  LONGUEUR_MAX_DOSSIER,
  SANS_DOSSIER,
  estDans,
  nomCourt,
  parentDe,
} from "~/lib/dossiers";
import { Input } from "~/components/ui/input";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { FiltreTags } from "./filtre-tags";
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

const ICONES_DOSSIERS: Record<string, LucideIcon> = {
  Entrée: Salad,
  Plat: UtensilsCrossed,
  Dessert: CakeSlice,
  Apéritif: Wine,
  "Pain et viennoiserie": Croissant,
  Sauces: Droplets,
  Salaison: Beef,
};

// Recherche, tags et dossier gardés tant que l’appli reste ouverte : au retour d’une fiche,
// on retrouve sa sélection. Écrit seulement côté navigateur.
const memoire = { search: "", tags: new Set<string>(), dossier: "" };

export default function HomePage() {
  const [search, setSearch] = useState(memoire.search);
  const [nouveauDossier, setNouveauDossier] = useState("");
  const [reorganiser, setReorganiser] = useState(false);
  const [dossierCible, setDossierCible] = useState("");
  const [selectedTags, setSelectedTags] = useState<Set<string>>(memoire.tags);
  const [dossier, setDossier] = useState<string>(memoire.dossier);
  useEffect(() => {
    memoire.search = search;
    memoire.tags = selectedTags;
    memoire.dossier = dossier;
  }, [search, selectedTags, dossier]);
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

  const { data: dossiersConnus } = api.recettes.dossiers.useQuery(undefined, {
    staleTime: 0,
    refetchOnMount: "always",
  });
  const creerDossier = api.recettes.creerDossier.useMutation({
    onSuccess: async (cree) => {
      setNouveauDossier("");
      await utils.recettes.dossiers.invalidate();
      toast.success(`Dossier « ${cree.nom} » créé.`);
    },
    onError: (e) => toast.error(e.message),
  });
  const deplacerDossier = api.recettes.deplacerDossier.useMutation({
    onSuccess: () => utils.recettes.dossiers.invalidate(),
    onError: (e) => toast.error(e.message),
  });
  const supprimerDossier = api.recettes.supprimerDossier.useMutation({
    onSuccess: async (res) => {
      setDossier((courant) => parentDe(courant));
      await utils.recettes.dossiers.invalidate();
      await utils.recettes.list.invalidate();
      toast.success(
        res.recettesLiberees > 0
          ? `Dossier supprimé. ${res.recettesLiberees} recette(s) conservée(s), sans dossier.`
          : "Dossier supprimé.",
      );
    },
    onError: (e) => toast.error(e.message),
  });

  function confirmerSuppression(chemin: string) {
    const n = (toutesLesRecettes ?? []).filter((r) => estDans(r.dossier, chemin)).length;
    const msg =
      n > 0
        ? `Supprimer le dossier « ${nomCourt(chemin)} » et ses sous-dossiers ? Les ${n} recette(s) qu’il contient sont conservées, elles se retrouvent sans dossier.`
        : `Supprimer le dossier « ${nomCourt(chemin)} » ?`;
    if (window.confirm(msg)) supprimerDossier.mutate({ chemin });
  }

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
  // Les tags de note (A à E) d’abord, puis les autres par ordre alphabétique, accents compris.
  const estNote = (tag: string) => /^note [A-E]$/.test(tag);
  const tagsTries = Array.from(recettesParTag.keys()).sort(
    (a, b) => Number(estNote(b)) - Number(estNote(a)) || a.localeCompare(b, "fr"),
  );

  // Première page : les dossiers. Dès qu'on cherche, qu'on filtre par tag ou
  // qu'on ouvre un dossier, on passe à la liste des recettes.
  const vueDossiers = !dossier && !search && selectedTags.size === 0 && !doublonsSeuls && !selectionMode;
  const dossiersRacine = (dossiersConnus ?? []).filter((d) => !d.includes("/"));
  const sousDossiers =
    dossier && dossier !== SANS_DOSSIER
      ? (dossiersConnus ?? []).filter((d) => parentDe(d) === dossier)
      : [];
  const nombreDans = (chemin: string) => (toutesLesRecettes ?? []).filter((r) => estDans(r.dossier, chemin)).length;
  const dossierSupprimable = !!dossier && dossier !== SANS_DOSSIER && !(DOSSIERS_DE_BASE as readonly string[]).includes(dossier);
  const nombreSansDossier = (toutesLesRecettes ?? []).filter((r) => !r.dossier).length;
  const dossiersAffiches = dossiersConnus ?? [];

  function tuile(nom: string) {
    const Icone = ICONES_DOSSIERS[nom] ?? Folder;
    return (
      <button
        key={nom}
        type="button"
        onClick={() => setDossier(nom)}
        className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border bg-card p-5 text-center transition-shadow hover:shadow-md"
      >
        <Icone className="size-9 text-orange-600" aria-hidden />
        <span className="font-medium">{nomCourt(nom)}</span>
        <span className="text-muted-foreground text-xs">{nombreDans(nom)} recette(s)</span>
      </button>
    );
  }

  function formulaireDossier(parent: string, placeholder: string) {
    return (
      <form
        className="mt-4 flex max-w-md items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (nouveauDossier.trim()) creerDossier.mutate({ nom: nouveauDossier, parent: parent || undefined });
        }}
      >
        <Input
          placeholder={placeholder}
          value={nouveauDossier}
          maxLength={LONGUEUR_MAX_DOSSIER}
          onChange={(e) => setNouveauDossier(e.target.value)}
        />
        <Button
          type="submit"
          variant="outline"
          className="cursor-pointer gap-1"
          disabled={!nouveauDossier.trim() || creerDossier.isPending}
        >
          <FolderPlus className="size-4" />
          Créer
        </Button>
      </form>
    );
  }

  async function deplacerSelection() {
    if (!dossierCible) return;
    const cibles = recettes?.filter((r) => selected.has(r.id)) ?? [];
    const dossierFinal = dossierCible === SANS_DOSSIER ? null : dossierCible;
    await Promise.all(cibles.map((r) => updateMutation.mutateAsync({ id: r.id, dossier: dossierFinal })));
    setDossierCible("");
    annulerSelection();
    await utils.recettes.list.invalidate();
    await utils.recettes.dossiers.invalidate();
    toast.success(`${cibles.length} recette(s) déplacée(s) vers « ${dossierFinal ?? "Sans dossier"} ».`);
  }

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
    const nombre = selected.size;
    setDeleteOpen(false);
    // Dans la vue des doublons, on reste en sélection pour continuer le tri.
    if (doublonsSeuls) setSelected(new Set());
    else annulerSelection();
    await utils.recettes.list.invalidate();
    toast.success(`${nombre} recette(s) supprimée(s).`);
  }

  async function ajouterTagSelection() {
    const nouveauTag = tagExistantOuSaisi(bulkTag, tagsTries);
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

  // Liste ouverte au départ dans la colonne de gauche, réduite sur téléphone.
  const menuTags = (ouvertAuDepart: boolean) => (
    <FiltreTags
      ouvertAuDepart={ouvertAuDepart}
      tags={tagsTries}
      choisis={selectedTags}
      nombre={(tag) => recettesParTag.get(tag)?.length ?? 0}
      basculer={toggleTag}
      vider={() => setSelectedTags(new Set())}
    />
  );

  return (
    <div className="mx-auto flex max-w-6xl gap-6 px-4 py-8">
      <aside className="sticky top-4 hidden max-h-[calc(100vh-2rem)] w-56 shrink-0 self-start overflow-y-auto md:block">
        {tagsTries.length > 0 && (
          <div className="mb-6">
            <h2 className="mb-2 font-semibold text-sm">Tags</h2>
            {menuTags(true)}
          </div>
        )}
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
        </div>

        {dossier && (
          <div className="mb-4 flex items-center gap-2">
            <Button
              variant="ghost"
              className="cursor-pointer gap-1 px-2"
              onClick={() => setDossier(dossier === SANS_DOSSIER ? "" : parentDe(dossier))}
            >
              <ArrowLeft className="size-4" />
              {parentDe(dossier) && dossier !== SANS_DOSSIER ? nomCourt(parentDe(dossier)) : "Tous les dossiers"}
            </Button>
            <h1 className="font-semibold text-lg">{dossier === SANS_DOSSIER ? "Sans dossier" : nomCourt(dossier)}</h1>
            {dossierSupprimable && (
              <Button
                variant="ghost"
                className="ml-auto cursor-pointer gap-1 px-2 text-destructive"
                disabled={supprimerDossier.isPending}
                onClick={() => confirmerSuppression(dossier)}
              >
                <Trash2 className="size-4" />
                Supprimer le dossier
              </Button>
            )}
          </div>
        )}

        {dossier && dossier !== SANS_DOSSIER && !search && selectedTags.size === 0 && !doublonsSeuls && !selectionMode && (
          <section className="mb-6">
            {sousDossiers.length > 0 && (
              <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {sousDossiers.map((nom) => tuile(nom))}
              </div>
            )}
            {formulaireDossier(dossier, "Nouveau sous-dossier (ex : Soupe)")}
          </section>
        )}

        {vueDossiers && (
          <section className="mb-8">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {dossiersRacine.map((nom, i) => (
                <div key={nom} className="flex flex-col gap-1">
                  {tuile(nom)}
                  {reorganiser && (
                    <div className="flex justify-center gap-2">
                      <Button
                        variant="outline"
                        size="icon"
                        className="cursor-pointer"
                        aria-label={`Avancer ${nom}`}
                        disabled={i === 0 || deplacerDossier.isPending}
                        onClick={() => deplacerDossier.mutate({ nom, sens: -1 })}
                      >
                        <ArrowLeft className="size-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        className="cursor-pointer"
                        aria-label={`Reculer ${nom}`}
                        disabled={i === dossiersRacine.length - 1 || deplacerDossier.isPending}
                        onClick={() => deplacerDossier.mutate({ nom, sens: 1 })}
                      >
                        <ArrowRight className="size-4" />
                      </Button>
                    </div>
                  )}
                </div>
              ))}
              {nombreSansDossier > 0 && (
                <button
                  type="button"
                  onClick={() => setDossier(SANS_DOSSIER)}
                  className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed bg-card p-5 text-center transition-shadow hover:shadow-md"
                >
                  <FolderOpen className="size-9 text-muted-foreground" aria-hidden />
                  <span className="font-medium">Sans dossier</span>
                  <span className="text-muted-foreground text-xs">{nombreSansDossier} recette(s)</span>
                </button>
              )}
            </div>

            {formulaireDossier("", "Nouveau dossier (ex : Soupes)")}
            <Button variant="ghost" className="mt-2 cursor-pointer" onClick={() => setReorganiser((v) => !v)}>
              {reorganiser ? "Terminer" : "Réorganiser les dossiers"}
            </Button>

          </section>
        )}

        {tagsTries.length > 0 && !selectionMode && <div className="mb-6 md:hidden">{menuTags(false)}</div>}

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
                  onClick={() => {
                    // Dans la vue des doublons, les ronds de sélection sont là d’emblée.
                    setDoublonsSeuls(!doublonsSeuls);
                    setSelectionMode(!doublonsSeuls);
                    setSelected(new Set());
                  }}
                >
                  {doublonsSeuls ? "Voir toutes les recettes" : `Doublons possibles (${doublons.size})`}
                </Button>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground text-sm">{selected.size} sélectionnée(s)</span>
              <Input
                placeholder="Tag à ajouter"
                value={bulkTag}
                onChange={(e) => setBulkTag(e.target.value)}
                list="tags-connus"
                className="w-48"
              />
              <datalist id="tags-connus">
                {suggererTags(bulkTag, tagsTries, []).map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
              <Button
                variant="outline"
                className="cursor-pointer"
                disabled={selected.size === 0 || !bulkTag.trim() || updateMutation.isPending}
                onClick={ajouterTagSelection}
              >
                Ajouter le tag
              </Button>
              <Select value={dossierCible} onValueChange={(v) => setDossierCible(v ?? "")}>
                <SelectTrigger className="w-44 cursor-pointer">
                  <SelectValue placeholder="Déplacer vers…" />
                </SelectTrigger>
                <SelectContent>
                  {dossiersAffiches.map((d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                  <SelectItem value={SANS_DOSSIER}>Sans dossier</SelectItem>
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                className="cursor-pointer"
                disabled={selected.size === 0 || !dossierCible || updateMutation.isPending}
                onClick={deplacerSelection}
              >
                Déplacer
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

        {isLoading && !vueDossiers && <p className="text-muted-foreground">Chargement...</p>}

        {!isLoading && !vueDossiers && recettes?.length === 0 && (
          <p className="text-muted-foreground">
            Aucune recette pour l’instant. Partage un lien depuis Instagram/TikTok ou clique sur
            « + Nouvelle recette ».
          </p>
        )}

        <div className={vueDossiers ? "hidden" : "grid gap-4 sm:grid-cols-2 lg:grid-cols-3"}>
          {recettes?.map((recette) => {
            const card = (
              <Card className="h-full transition-shadow hover:shadow-md">
                <div className="relative h-40 w-full overflow-hidden rounded-t-xl bg-muted">
                  {selectionMode && (
                    <Checkbox
                      checked={selected.has(recette.id)}
                      onCheckedChange={() => toggleSelection(recette.id)}
                      className="absolute top-2 left-2 z-10 size-6 cursor-pointer rounded-full bg-background"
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
