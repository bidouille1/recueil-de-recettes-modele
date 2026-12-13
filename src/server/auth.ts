import NextAuth, { type DefaultSession } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { motDePasseValide } from "~/lib/password";
import { IDENTIFIANT, lireEmpreinte, versionAcces } from "~/server/mot-de-passe";

declare module "next-auth" {
  interface Session extends DefaultSession {
    user: {
      id: string;
    } & DefaultSession["user"];
    version?: string;
  }
}

export const { auth, handlers, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: "jwt" },
  providers: [
    Credentials({
      credentials: {
        username: { label: "Identifiant", type: "text" },
        password: { label: "Mot de passe", type: "password" },
      },
      async authorize(credentials) {
        const { username, password } = credentials ?? {};
        const empreinte = await lireEmpreinte();
        if (
          username === IDENTIFIANT &&
          typeof password === "string" &&
          empreinte &&
          (await motDePasseValide(password, empreinte))
        ) {
          return { id: "owner", name: IDENTIFIANT, version: versionAcces(empreinte) };
        }
        // Ralentit les essais automatiques de mots de passe.
        await new Promise((resolve) => setTimeout(resolve, 1000));
        return null;
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.version = (user as { version?: string }).version;
      }
      return token;
    },
    session({ session, token }) {
      if (token.id && session.user) session.user.id = token.id as string;
      session.version = token.version as string | undefined;
      return session;
    },
  },
  pages: {
    signIn: "/admin/signin",
  },
});

export async function isAdmin(): Promise<boolean> {
  const session = await auth();
  if (session?.user?.id !== "owner" || !session.version) return false;
  // Une connexion d'avant le dernier changement de mot de passe n'est plus valable.
  const empreinte = await lireEmpreinte();
  return empreinte !== null && versionAcces(empreinte) === session.version;
}
