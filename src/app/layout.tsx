import "~/styles/globals.css";

import { type Metadata, type Viewport } from "next";
import { Geist } from "next/font/google";

import { ServiceWorker } from "~/components/service-worker";
import { TRPCReactProvider } from "~/trpc/react";

export const metadata: Metadata = {
  title: {
    default: "Recueil de Recettes",
    template: "%s | Recueil de Recettes",
  },
  description: "Capturez une recette partagée depuis Instagram, Facebook, TikTok ou un site web (texte, audio, vidéo), structurée par IA, puis classée, imprimée et partagée.",
  // Recueil privé : ne pas apparaître dans les moteurs de recherche.
  robots: { index: false, follow: false },
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#EA580C",
};

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist-sans",
});

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" className={`${geist.variable}`}>
      <body>
        <TRPCReactProvider>
          {children}
          <ServiceWorker />
        </TRPCReactProvider>
      </body>
    </html>
  );
}
