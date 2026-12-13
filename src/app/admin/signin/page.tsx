import { Suspense } from "react";
import { lireEmpreinte } from "~/server/mot-de-passe";
import { SignInForm } from "./signin-form";

export const dynamic = "force-dynamic";

export default async function AdminSignInPage() {
  const premiereFois = (await lireEmpreinte()) === null;
  return (
    <Suspense fallback={null}>
      <SignInForm premiereFois={premiereFois} />
    </Suspense>
  );
}
