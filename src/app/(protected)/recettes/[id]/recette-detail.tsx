"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { api, type RouterOutputs } from "~/trpc/react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "~/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { PastilleSante } from "./pastille-sante";
import { avecTagDeNote } from "~/lib/nutrition";
import { PhotoUpload } from "~/components/photo-upload";
import { LinkButton } from "~/components/ui/link-button";
import { StarRating } from "~/components/star-rating";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { SANS_DOSSIER } from "~/lib/dossiers";
import { suggererTags, tagExistantOuSaisi } from "~/lib/tags";
import { afficherQuantite, annoterMesures, quantiteEnLigne } from "~/lib/mesures";

type Recette = RouterOutputs["recettes"]["get"];
type GroupeIngredients = Recette["ingredients"][number];
type Ingredient = GroupeIngredients["ingredients"][number];
type Etape = Recette["etapes"][number];

function isHttpUrl(value: string) {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export function RecetteDetail({ recette, dejaPresente }: { recette: Recette; dejaPresente: boolean }) {
  const router = useRouter();
  const utils = api.useUtils();
  const { data: dossiersConnus } = api.recettes.dossiers.useQuery();
  const [tags, setTags] = useState<string[]>(recette.tags);
  const [nouveauTag, setNouveauTag] = useState("");
  // Le tag de note est posé par le serveur : on le reporte ici pour ne pas l'effacer en enregistrant.
  const lettre = recette.nutrition?.lettre ?? null;
  useEffect(() => {
    setTags((prev) => {
      const suite = avecTagDeNote(prev, lettre);
      return suite.join() === prev.join() ? prev : suite;
    });
  }, [lettre]);
  const { data: tagsConnus } = api.recettes.tagsExistants.useQuery();
  const [dossier, setDossier] = useState(recette.dossier ?? "");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [relireOpen, setRelireOpen] = useState(false);
  const [texteACompleter, setTexteACompleter] = useState("");

  const [editMode, setEditMode] = useState(false);
  const [titre, setTitre] = useState(recette.titre);
  const [nombrePersonnes, setNombrePersonnes] = useState(
    recette.nombrePersonnes ? String(recette.nombrePersonnes) : "",
  );
  const [modeCuisson, setModeCuisson] = useState(recette.modeCuisson ?? "");
  const [lienOrigine, setLienOrigine] = useState(recette.lienOrigine ?? "");
  const [groupes, setGroupes] = useState<GroupeIngredients[]>(recette.ingredients);
  const [etapes, setEtapes] = useState<Etape[]>(recette.etapes);
  const [dragging, setDragging] = useState<{ g: number; i: number } | null>(null);
  const [dragOver, setDragOver] = useState<{ g: number; i: number } | null>(null);

  function entrerEnEdition() {
    setTitre(recette.titre);
    setNombrePersonnes(recette.nombrePersonnes ? String(recette.nombrePersonnes) : "");
    setModeCuisson(recette.modeCuisson ?? "");
    setLienOrigine(recette.lienOrigine ?? "");
    setGroupes(recette.ingredients);
    setEtapes(recette.etapes);
    setEditMode(true);
  }

  const restructurer = api.recettes.restructurer.useMutation({
    onSuccess: async () => {
      await utils.recettes.get.invalidate({ id: recette.id });
      router.refresh();
      toast.success("Recette structurée.");
    },
    onError: () => toast.error("Erreur lors de la structuration."),
  });

  const { data: doublons } = api.recettes.doublons.useQuery({ id: recette.id });

  const relire = api.recettes.relire.useMutation({
    onSuccess: async ({ trouve, manuscrit }) => {
      if (!trouve) {
        toast.error(
          manuscrit
            ? "Écriture manuscrite : lecture automatique trop peu fiable, rien n’a été rempli."
            : "La source n’a pas donné de recette assez complète, la fiche n’a pas été modifiée.",
        );
        return;
      }
      await utils.recettes.get.invalidate({ id: recette.id });
      await utils.recettes.list.invalidate();
      setTags((prev) => prev.filter((t) => t !== "à compléter" && t !== "à vérifier"));
      router.refresh();
      toast.success("Recette relue.");
    },
    onError: () => toast.error("Erreur lors de la relecture."),
  });

  const update = api.recettes.update.useMutation({
    onSuccess: async () => {
      await utils.recettes.get.invalidate({ id: recette.id });
      await utils.recettes.list.invalidate();
      router.refresh();
      toast.success("Recette mise à jour.");
    },
    onError: () => toast.error("Erreur lors de la mise à jour."),
  });

  const remove = api.recettes.delete.useMutation({
    onSuccess: async () => {
      await utils.recettes.list.invalidate();
      toast.success("Recette supprimée.");
      router.push("/");
    },
    onError: () => toast.error("Erreur lors de la suppression."),
  });

  function saveClassement() {
    update.mutate({ id: recette.id, tags, dossier: dossier.trim() || null });
  }

  function ajouterTag() {
    ajouterTagNomme(nouveauTag);
  }

  function ajouterTagNomme(saisie: string) {
    // On reprend l'orthographe d'un tag existant plutôt que d'en créer un presque identique.
    const t = tagExistantOuSaisi(saisie, [...(tagsConnus ?? []), ...tags]);
    if (!t || tags.includes(t)) {
      setNouveauTag("");
      return;
    }
    setTags((prev) => [...prev, t]);
    setNouveauTag("");
  }

  function retirerTag(t: string) {
    setTags((prev) => prev.filter((x) => x !== t));
  }

  function enregistrerEdition() {
    update.mutate(
      {
        id: recette.id,
        titre: titre.trim() || recette.titre,
        nombrePersonnes: nombrePersonnes.trim() ? Number(nombrePersonnes) : null,
        modeCuisson: modeCuisson.trim() || null,
        lienOrigine: lienOrigine.trim() || null,
        ingredients: groupes
          .map((g) => ({ ...g, ingredients: g.ingredients.filter((ing: Ingredient) => ing.nom.trim()) }))
          .filter((g) => g.ingredients.length > 0),
        etapes: etapes
          .map((e, i) => ({ ...e, numero: i + 1 }))
          .filter((e) => e.texte.trim()),
      },
      { onSuccess: () => setEditMode(false) },
    );
  }

  function updateIngredient(g: number, i: number, changes: Partial<Ingredient>) {
    setGroupes((prev) =>
      prev.map((groupe, gi) =>
        gi !== g
          ? groupe
          : { ...groupe, ingredients: groupe.ingredients.map((ing: Ingredient, ii: number) => (ii === i ? { ...ing, ...changes } : ing)) },
      ),
    );
  }

  function removeIngredient(g: number, i: number) {
    setGroupes((prev) =>
      prev.map((groupe, gi) =>
        gi !== g ? groupe : { ...groupe, ingredients: groupe.ingredients.filter((_: Ingredient, ii: number) => ii !== i) },
      ),
    );
  }

  function addIngredient(g: number) {
    setGroupes((prev) =>
      prev.map((groupe, gi) =>
        gi !== g
          ? groupe
          : { ...groupe, ingredients: [...groupe.ingredients, { nom: "", quantiteMetrique: null, uniteMetrique: null }] },
      ),
    );
  }

  function updateGroupeTitre(g: number, titre: string) {
    setGroupes((prev) => prev.map((groupe, gi) => (gi !== g ? groupe : { ...groupe, titre: titre || null })));
  }

  function addGroupe() {
    setGroupes((prev) => [...prev, { titre: null, ingredients: [{ nom: "", quantiteMetrique: null, uniteMetrique: null }] }]);
  }

  function removeGroupe(g: number) {
    setGroupes((prev) => prev.filter((_, gi) => gi !== g));
  }

  function handleDrop(targetG: number, targetI: number) {
    if (!dragging) return;
    const { g: srcG, i: srcI } = dragging;
    if (srcG === targetG && srcI === targetI) { setDragging(null); setDragOver(null); return; }
    setGroupes((prev) => {
      const next = prev.map((g) => ({ ...g, ingredients: [...g.ingredients] }));
      const [item] = next[srcG]!.ingredients.splice(srcI, 1);
      next[targetG]!.ingredients.splice(targetI, 0, item!);
      return next;
    });
    setDragging(null);
    setDragOver(null);
  }

  function updateEtape(i: number, texte: string) {
    setEtapes((prev) => prev.map((e, idx) => (idx === i ? { ...e, texte } : e)));
  }

  function partagerParEmail() {
    const sujet = `Recette : ${recette.titre}`;
    const lignesIngredients = recette.ingredients
      .map((g) => {
        const items = g.ingredients
          .map((ing: Ingredient) => `- ${[annoterMesures(ing.nom), quantiteEnLigne(ing)].filter(Boolean).join(" : ")}`)
          .join("\n");
        return g.titre ? `${g.titre} :\n${items}` : items;
      })
      .join("\n\n");
    const lignesEtapes = recette.etapes.map((e) => `${e.numero}. ${annoterMesures(e.texte)}`).join("\n");
    const corps = [
      `Ingrédients :\n${lignesIngredients || "(à compléter)"}`,
      `Étapes :\n${lignesEtapes || "(à compléter)"}`,
      recette.lienOrigine ? `Source : ${recette.lienOrigine}` : null,
    ]
      .filter(Boolean)
      .join("\n\n");
    window.location.href = `mailto:?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps)}`;
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-4 flex items-center justify-between gap-2">
        <LinkButton href="/" variant="ghost" className="cursor-pointer">
          ← Retour à mes recettes
        </LinkButton>
        <Button variant="outline" className="cursor-pointer" onClick={partagerParEmail}>
          Partager par email
        </Button>
      </div>

      {dejaPresente && (
        <p className="mb-4 rounded-md border bg-muted p-3 text-sm">
          Cette recette était déjà dans ton recueil : voici la fiche existante, aucun doublon n’a été créé.
          Si elle est mal traduite, utilise « Relire et traduire » en bas de page.
        </p>
      )}

      {doublons && doublons.length > 0 && (
        <div className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <p className="font-medium">Doublon possible (même lien ou même titre) :</p>
          <ul className="mt-1 grid gap-1">
            {doublons.map((d) => (
              <li key={d.id}>
                <Link href={`/recettes/${d.id}`} className="cursor-pointer underline">
                  {d.titre}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="relative mb-6 h-56 w-full overflow-hidden rounded-xl bg-muted">
        {recette.photoIllustrationUrl ? (
          <Image
            src={`/api/photo/${recette.id}?v=${encodeURIComponent(recette.photoIllustrationUrl)}`}
            alt={recette.titre}
            fill
            unoptimized
            className="object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground text-sm">
            Aucune photo pour cette recette
          </div>
        )}
      </div>
      <div className="mb-6">
        <PhotoUpload
          kind="illustration"
          onUploaded={(key) => update.mutate({ id: recette.id, photoIllustrationUrl: key })}
        />
      </div>

      {!editMode ? (
        <>
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="min-w-0 break-words text-2xl font-semibold">{recette.titre}</h1>
              <PastilleSante recette={recette} />
            </div>
            <Button variant="outline" className="cursor-pointer" onClick={entrerEnEdition}>
              Modifier
            </Button>
          </div>

          <div className="mb-2">
            <StarRating value={recette.note} onChange={(note) => update.mutate({ id: recette.id, note })} />
          </div>

          <div className="mb-4 flex flex-wrap gap-3 text-muted-foreground text-sm">
            {recette.nombrePersonnes && <span>{recette.nombrePersonnes} personnes</span>}
            {recette.modeCuisson && <span>{recette.modeCuisson}</span>}
            {recette.lienOrigine && isHttpUrl(recette.lienOrigine) && (
              <a
                href={recette.lienOrigine}
                target="_blank"
                rel="noreferrer"
                className="cursor-pointer underline"
              >
                Voir la source
              </a>
            )}
          </div>
        </>
      ) : (
        <section className="mb-6 grid gap-3 rounded-md border p-4">
          <h2 className="font-semibold">Modifier la recette</h2>
          <div className="grid gap-1">
            <label className="text-muted-foreground text-xs">Titre</label>
            <Input value={titre} onChange={(e) => setTitre(e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1">
              <label className="text-muted-foreground text-xs">Nombre de personnes</label>
              <Input
                type="number"
                min={1}
                value={nombrePersonnes}
                onChange={(e) => setNombrePersonnes(e.target.value)}
              />
            </div>
            <div className="grid gap-1">
              <label className="text-muted-foreground text-xs">Mode de cuisson</label>
              <Input value={modeCuisson} onChange={(e) => setModeCuisson(e.target.value)} />
            </div>
          </div>
          <div className="grid gap-1">
            <label className="text-muted-foreground text-xs">Lien d’origine</label>
            <Input
              value={lienOrigine}
              onChange={(e) => setLienOrigine(e.target.value)}
              placeholder="https://..."
            />
          </div>

          <div className="mt-2">
            <label className="mb-1 block text-muted-foreground text-xs">Ingrédients</label>
            <div className="grid gap-4">
              {groupes.map((groupe, gi) => (
                <div key={gi} className="rounded-md border p-3">
                  <div className="mb-2 flex items-center gap-2">
                    <Input
                      placeholder="Nom de la liste (ex: Pâte, Glaçage…)"
                      value={groupe.titre ?? ""}
                      onChange={(e) => updateGroupeTitre(gi, e.target.value)}
                      className="text-sm font-medium"
                    />
                    {groupes.length > 1 && (
                      <Button
                        variant="ghost"
                        className="cursor-pointer text-destructive"
                        onClick={() => removeGroupe(gi)}
                        title="Supprimer cette liste"
                      >
                        ✕
                      </Button>
                    )}
                  </div>
                  <div className="grid gap-1">
                    {groupe.ingredients.map((ing: Ingredient, i: number) => {
                      const isDraggingThis = dragging?.g === gi && dragging?.i === i;
                      const isDragTarget = dragOver?.g === gi && dragOver?.i === i;
                      return (
                        <div
                          key={i}
                          draggable
                          onDragStart={() => setDragging({ g: gi, i })}
                          onDragOver={(e) => { e.preventDefault(); setDragOver({ g: gi, i }); }}
                          onDrop={() => handleDrop(gi, i)}
                          onDragEnd={() => { setDragging(null); setDragOver(null); }}
                          className={`grid grid-cols-[auto_1fr_1fr_auto] items-start gap-2 rounded px-1 py-1 transition-colors sm:grid-cols-[auto_2fr_0.7fr_0.8fr_auto] ${isDraggingThis ? "opacity-40" : ""} ${isDragTarget ? "bg-muted" : ""}`}
                        >
                          <span className="cursor-grab select-none pt-1 text-muted-foreground">⠿</span>
                          <Textarea
                            placeholder="Ingrédient"
                            rows={1}
                            className="col-span-2 min-h-8 py-1 sm:col-span-1"
                            value={ing.nom}
                            onChange={(e) => updateIngredient(gi, i, { nom: e.target.value })}
                          />
                          <Input
                            className="order-1 col-start-2 sm:order-none sm:col-start-auto"
                            placeholder="Quantité"
                            value={ing.quantiteMetrique ?? ""}
                            onChange={(e) => updateIngredient(gi, i, { quantiteMetrique: e.target.value || null })}
                          />
                          <Input
                            className="order-1 sm:order-none"
                            placeholder="g"
                            value={ing.uniteMetrique ?? ""}
                            onChange={(e) => updateIngredient(gi, i, { uniteMetrique: e.target.value || null })}
                          />
                          <Button
                            variant="ghost"
                            className="cursor-pointer"
                            onClick={() => removeIngredient(gi, i)}
                          >
                            ✕
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-2 cursor-pointer"
                    onClick={() => addIngredient(gi)}
                  >
                    + Ingrédient
                  </Button>
                </div>
              ))}
            </div>
            <Button
              variant="outline"
              className="mt-3 cursor-pointer"
              onClick={addGroupe}
            >
              + Nouvelle liste d’ingrédients
            </Button>
          </div>

          <div className="mt-2">
            <label className="mb-1 block text-muted-foreground text-xs">Étapes</label>
            <div className="grid gap-2">
              {etapes.map((etape, i) => (
                <div key={i} className="flex items-start gap-2">
                  <span className="mt-2 text-muted-foreground text-sm">{i + 1}.</span>
                  <Textarea
                    value={etape.texte}
                    onChange={(e) => updateEtape(i, e.target.value)}
                    rows={2}
                    className="flex-1"
                  />
                  <Button
                    variant="ghost"
                    className="cursor-pointer"
                    onClick={() => setEtapes((prev) => prev.filter((_, idx) => idx !== i))}
                  >
                    ✕
                  </Button>
                </div>
              ))}
            </div>
            <Button
              variant="outline"
              className="mt-2 cursor-pointer"
              onClick={() => setEtapes((prev) => [...prev, { numero: prev.length + 1, texte: "" }])}
            >
              + Ajouter une étape
            </Button>
          </div>

          <div className="mt-2 flex gap-2">
            <Button onClick={enregistrerEdition} disabled={update.isPending} className="cursor-pointer">
              Enregistrer
            </Button>
            <Button variant="outline" className="cursor-pointer" onClick={() => setEditMode(false)}>
              Annuler
            </Button>
          </div>
        </section>
      )}

      <section className="mb-6">
        <h2 className="mb-2 font-semibold">Classement</h2>
        <div className="grid gap-1">
          <label className="text-muted-foreground text-xs">Tags (un par un)</label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={nouveauTag}
              onChange={(e) => setNouveauTag(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  ajouterTag();
                }
              }}
              placeholder="Chercher ou créer un tag"
              className="w-48"
            />
            <Button variant="outline" className="cursor-pointer" onClick={ajouterTag}>
              Ajouter
            </Button>
          </div>
          {suggererTags(nouveauTag, tagsConnus ?? [], tags).length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-muted-foreground text-xs">Existants :</span>
              {suggererTags(nouveauTag, tagsConnus ?? [], tags).map((t) => (
                <Badge key={t} variant="secondary" className="cursor-pointer" onClick={() => ajouterTagNomme(t)}>
                  + {t}
                </Badge>
              ))}
            </div>
          )}
          <div className="mt-1 flex flex-wrap gap-1">
            {tags.map((t) => (
              <Badge key={t} variant="outline" className="cursor-pointer" onClick={() => retirerTag(t)}>
                {t} ✕
              </Badge>
            ))}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="grid gap-1">
            <label className="text-muted-foreground text-xs">Dossier</label>
            <Select value={dossier || SANS_DOSSIER} onValueChange={(v) => setDossier(!v || v === SANS_DOSSIER ? "" : v)}>
              <SelectTrigger className="w-56 cursor-pointer">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SANS_DOSSIER}>Sans dossier</SelectItem>
                {(dossiersConnus ?? []).map((d) => (
                  <SelectItem key={d} value={d}>
                    {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={saveClassement} disabled={update.isPending} className="cursor-pointer">
            Enregistrer
          </Button>
        </div>
      </section>

      {recette.ingredients.length === 0 && recette.etapes.length === 0 && !editMode && (
        <section className="mb-6 rounded-md border border-dashed p-4">
          <h2 className="mb-1 font-semibold">Fiche à compléter</h2>
          {(recette.photoSourceUrl ?? recette.lienOrigine) && (
            <Button
              variant="outline"
              className="mb-3 cursor-pointer"
              disabled={relire.isPending}
              onClick={() => relire.mutate({ id: recette.id })}
            >
              {relire.isPending
                ? "Relecture en cours..."
                : recette.photoSourceUrl
                  ? "Relire la photo"
                  : "Relire le lien d’origine"}
            </Button>
          )}
          <p className="mb-3 text-muted-foreground text-sm">
            Le partage n’a pas transmis assez de contenu pour structurer la recette. Avec Instagram/TikTok,
            seule la légende du post est transmise — si la recette est seulement parlée ou affichée à
            l’écran dans la vidéo, elle n’est pas récupérable automatiquement. Ouvre la publication dans
            Instagram, copie sa légende ou retranscris la recette toi-même, puis colle le texte ici pour
            que l’IA la structure.
          </p>
          <Textarea
            value={texteACompleter}
            onChange={(e) => setTexteACompleter(e.target.value)}
            rows={6}
            placeholder="Colle ici le texte complet de la recette..."
            className="mb-2"
          />
          <Button
            disabled={!texteACompleter.trim() || restructurer.isPending}
            className="cursor-pointer"
            onClick={() => restructurer.mutate({ id: recette.id, texte: texteACompleter })}
          >
            {restructurer.isPending ? "Structuration en cours..." : "Structurer avec l’IA"}
          </Button>
        </section>
      )}

      <section className="mb-6">
        <h2 className="mb-2 font-semibold">Ingrédients</h2>
        {recette.ingredients.length === 0 ? (
          <p className="text-muted-foreground text-sm">Aucun ingrédient pour l’instant.</p>
        ) : (
          <div className="grid gap-4">
            {recette.ingredients.map((groupe, gi) => (
              <div key={gi}>
                {groupe.titre && (
                  <h3 className="mb-1 font-medium text-sm">{groupe.titre}</h3>
                )}
                <Table className="table-fixed">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Ingrédient</TableHead>
                      <TableHead className="w-[30%]">Métrique</TableHead>
                      <TableHead className="w-[24%]">Impérial</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {groupe.ingredients.map((ing: Ingredient, i: number) => {
                      const { metrique, imperial } = afficherQuantite(ing);
                      return (
                        <TableRow key={i}>
                          <TableCell className="whitespace-normal break-words">{annoterMesures(ing.nom)}</TableCell>
                          <TableCell className="whitespace-normal break-words">{metrique}</TableCell>
                          <TableCell className="whitespace-normal break-words">{imperial}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="mb-6">
        <h2 className="mb-2 font-semibold">Étapes</h2>
        {recette.etapes.length === 0 ? (
          <p className="text-muted-foreground text-sm">Aucune étape pour l’instant.</p>
        ) : (
          <ol className="grid gap-2">
            {recette.etapes.map((etape) => (
              <li key={etape.numero} className="flex gap-2">
                <span className="font-semibold">{etape.numero}.</span>
                <span className="min-w-0 break-words">{annoterMesures(etape.texte)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <div className="flex flex-wrap gap-2">
        {(recette.photoSourceUrl ?? recette.lienOrigine) &&
          (recette.ingredients.length > 0 || recette.etapes.length > 0) && (
            <Dialog open={relireOpen} onOpenChange={setRelireOpen}>
              <DialogTrigger
                render={<Button variant="outline" className="cursor-pointer" disabled={relire.isPending} />}
              >
                {relire.isPending ? "Relecture en cours..." : "Relire et traduire"}
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Relire et traduire cette recette ?</DialogTitle>
                </DialogHeader>
                <p className="text-muted-foreground text-sm">
                  La recette est relue depuis sa source et remplace le titre, les ingrédients et les étapes, y compris
                  tes corrections à la main. Si la source ne donne plus assez de contenu, rien n’est modifié.
                </p>
                <DialogFooter>
                  <Button variant="outline" className="cursor-pointer" onClick={() => setRelireOpen(false)}>
                    Annuler
                  </Button>
                  <Button
                    className="cursor-pointer"
                    onClick={() => {
                      setRelireOpen(false);
                      relire.mutate({ id: recette.id, remplacer: true });
                    }}
                  >
                    Relire et remplacer
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        <a href={`/api/recettes/${recette.id}/pdf`} target="_blank" rel="noreferrer">
          <Button variant="outline" className="cursor-pointer">
            Exporter en PDF
          </Button>
        </a>

        <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <DialogTrigger render={<Button variant="destructive" className="cursor-pointer" />}>
            Supprimer
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Supprimer cette recette ?</DialogTitle>
            </DialogHeader>
            <p className="text-muted-foreground text-sm">
              Cette action est définitive et supprime aussi les photos et le PDF associés.
            </p>
            <DialogFooter>
              <Button variant="outline" className="cursor-pointer" onClick={() => setDeleteOpen(false)}>
                Annuler
              </Button>
              <Button
                variant="destructive"
                className="cursor-pointer"
                disabled={remove.isPending}
                onClick={() => remove.mutate({ id: recette.id })}
              >
                Supprimer définitivement
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </main>
  );
}
