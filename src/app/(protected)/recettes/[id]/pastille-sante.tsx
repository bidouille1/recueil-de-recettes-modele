"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { signatureIngredients, tagDeNote, type Lettre } from "~/lib/nutrition";
import { api, type RouterOutputs } from "~/trpc/react";

const COULEURS: Record<Lettre, string> = {
  A: "bg-green-700 text-white",
  B: "bg-lime-500 text-black",
  C: "bg-yellow-400 text-black",
  D: "bg-orange-500 text-black",
  E: "bg-red-600 text-white",
};

/** Note santé de la recette. Le calcul se lance seul à l'ouverture s'il manque ou si les ingrédients ont changé. */
export function PastilleSante({ recette }: { recette: RouterOutputs["recettes"]["get"] }) {
  const router = useRouter();
  const utils = api.useUtils();
  const signature = signatureIngredients(recette.ingredients);
  const note = recette.nutrition?.version === 2 && recette.nutrition.signature === signature ? recette.nutrition : null;
  const { mutate: calculer } = api.recettes.calculerNote.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.recettes.get.invalidate({ id: recette.id }),
        utils.recettes.list.invalidate(),
        utils.recettes.tagsExistants.invalidate(),
      ]);
      router.refresh();
    },
  });

  const tagAbsent = !!note?.lettre && !recette.tags.includes(tagDeNote(note.lettre));

  // Une seule tentative par version des ingrédients. En cas d'échec, nouvel essai à la prochaine ouverture.
  const dejaTente = useRef<string | null>(null);
  useEffect(() => {
    const essai = `${signature}|${tagAbsent}`;
    if ((note && !tagAbsent) || !signature || dejaTente.current === essai) return;
    dejaTente.current = essai;
    calculer({ id: recette.id });
  }, [note, tagAbsent, signature, calculer, recette.id]);

  if (!note?.lettre) return null;

  const libelle = `Note santé ${note.lettre}, de A (le mieux) à E`;
  return (
    <span
      role="img"
      aria-label={libelle}
      title={libelle}
      className={`flex size-8 shrink-0 items-center justify-center rounded-full font-bold ${COULEURS[note.lettre]}`}
    >
      {note.lettre}
    </span>
  );
}
