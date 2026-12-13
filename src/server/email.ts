import { env } from "~/env";

/** Adresse du site, fixée par Vercel : jamais déduite de la requête, sinon un tiers pourrait détourner le lien. */
function adresseSite(): string {
  const domaine = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return domaine ? `https://${domaine}` : `http://localhost:${process.env.PORT ?? 3000}`;
}

/** Envoie le lien de nouveau mot de passe au propriétaire, par Resend. */
export async function envoyerLienMotDePasse(jeton: string): Promise<void> {
  const lien = `${adresseSite()}/admin/signin#jeton=${jeton}`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      // Expéditeur de Resend, utilisable sans nom de domaine, uniquement vers l'adresse du compte Resend.
      from: "Recueil de Recettes <onboarding@resend.dev>",
      to: [env.OWNER_EMAIL],
      subject: "Choisir un nouveau mot de passe",
      text: `Bonjour,\n\nPour choisir un nouveau mot de passe, ouvre ce lien :\n${lien}\n\nIl est valable 30 minutes et ne sert qu'une fois. Si tu n'as rien demandé, ignore cet email : ton mot de passe ne change pas.`,
      html: `<p>Bonjour,</p><p><a href="${lien}">Choisir un nouveau mot de passe</a></p><p>Ce lien est valable 30 minutes et ne sert qu'une fois. Si tu n'as rien demandé, ignore cet email : ton mot de passe ne change pas.</p>`,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Resend a répondu ${res.status} : ${(await res.text()).slice(0, 300)}`);
}
