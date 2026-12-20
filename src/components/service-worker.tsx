"use client";

import { useEffect } from "react";

/** Installe public/sw.js, qui affiche « Import en cours » dès qu'une recette est partagée vers l'appli. */
export function ServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((e: unknown) => console.error("Service worker non installé", e));
    }
  }, []);
  return null;
}
