import { createHash, timingSafeEqual } from "node:crypto";
import NextAuth, { type DefaultSession } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { env } from "~/env";

declare module "next-auth" {
  interface Session extends DefaultSession {
    user: {
      id: string;
    } & DefaultSession["user"];
  }
}

/** Comparaison à durée constante : le temps de réponse ne révèle rien sur la valeur attendue. */
function identique(saisi: unknown, attendu: string): boolean {
  if (typeof saisi !== "string") return false;
  const empreinte = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(empreinte(saisi), empreinte(attendu));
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
        const nomOk = identique(credentials?.username, env.ADMIN_USERNAME);
        const motDePasseOk = identique(credentials?.password, env.ADMIN_PASSWORD);
        if (nomOk && motDePasseOk) return { id: "owner", name: env.ADMIN_USERNAME };
        // Ralentit les essais automatiques de mots de passe.
        await new Promise((resolve) => setTimeout(resolve, 1000));
        return null;
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) token.id = user.id;
      return token;
    },
    session({ session, token }) {
      if (token.id && session.user) session.user.id = token.id as string;
      return session;
    },
  },
  pages: {
    signIn: "/admin/signin",
  },
});

export async function isAdmin(): Promise<boolean> {
  const session = await auth();
  return session?.user?.id === "owner";
}
