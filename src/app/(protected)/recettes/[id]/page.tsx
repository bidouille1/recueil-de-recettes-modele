import { notFound } from "next/navigation";
import { TRPCError } from "@trpc/server";
import { api } from "~/trpc/server";
import { RecetteDetail } from "./recette-detail";

export default async function RecetteDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ deja?: string }>;
}) {
  const { id } = await params;
  const { deja } = await searchParams;

  try {
    const recette = await api.recettes.get({ id });
    return <RecetteDetail recette={recette} dejaPresente={deja === "1"} />;
  } catch (e) {
    if (e instanceof TRPCError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
}
