# Recueil de Recettes

Une appli privée pour garder ses recettes. Tu partages un lien (Instagram, Facebook, TikTok, site web), une capture d'écran ou un texte : l'IA range la recette, la traduit en français et affiche les mesures métriques et impériales.

Chaque installation est **indépendante** : tes recettes, tes photos, tes comptes. La personne qui t'a donné ce modèle ne voit rien.

## Ce qu'il te faut

| Service | Sert à | Prix (vérifié en décembre 2026) |
|---|---|---|
| [GitHub](https://github.com) | garder le code de l'appli | gratuit |
| [Vercel](https://vercel.com) | faire tourner l'appli | gratuit (offre Hobby) |
| [Neon](https://neon.com) | garder les recettes | gratuit, sans carte bancaire, 1 Go |
| [Cloudflare R2](https://dash.cloudflare.com) | garder les photos | gratuit jusqu'à 10 Go, mais il faut souscrire à R2 (étape de paiement) |
| [Resend](https://resend.com) | l'email « mot de passe oublié » | offre gratuite |
| [Groq](https://console.groq.com) | l'IA qui lit les recettes | offre gratuite, avec des limites par minute et par jour |

Compte environ une heure. **Garde tes clés pour toi** : ne les envoie ni par message, ni par mail, et ne les mets jamais dans GitHub.

## Installation

Prépare une note privée (ou ton gestionnaire de mots de passe) pour les 10 valeurs ci-dessous.

### 1. Copier le code sur ton GitHub
Sur la page GitHub de ce modèle, clique sur **Use this template**, puis **Create a new repository**. Choisis **Private**.

### 2. Créer la base (Neon)
1. Crée un projet, dans une région d'Europe.
2. Clique sur **Connect** et copie l'adresse qui commence par `postgresql://` → `DATABASE_URL`

Les tables se créent toutes seules au premier déploiement.

### 3. Créer l'espace photos (Cloudflare R2)
1. Dans **Storage & databases > R2 > Overview**, crée un bucket **privé** (ex : `mes-recettes`) → `R2_BUCKET_NAME`
2. Sur la page R2, à côté de **API Tokens**, clique sur **Manage**, puis crée un jeton avec la permission **Object Read and Write**, limité à ce bucket.
3. Copie tout de suite, car la clé secrète ne s'affiche qu'une fois :
   - **Access Key ID** → `R2_ACCESS_KEY_ID`
   - **Secret Access Key** → `R2_SECRET_ACCESS_KEY`
   - l'adresse `https://….r2.cloudflarestorage.com` → `R2_ENDPOINT`

Si tu as choisi la juridiction **EU** pour le bucket, prends l'adresse qui contient `.eu.r2.cloudflarestorage.com`.

### 4. Créer la clé de l'IA (Groq)
Dans **API Keys**, crée une clé → `GROQ_API_KEY`

### 5. Préparer l'email « mot de passe oublié » (Resend)
1. Crée ton compte Resend **avec l'adresse email où tu veux recevoir le lien**. Sans nom de domaine, Resend n'envoie qu'à cette adresse.
2. Dans **API Keys**, crée une clé avec la permission **Sending access** → `RESEND_API_KEY`
3. L'adresse du compte → `OWNER_EMAIL`

### 6. Choisir ton identifiant
- `ADMIN_USERNAME` : l'identifiant de ton choix. Évite ton prénom ou ton pseudo public.
- `AUTH_SECRET` : une longue suite au hasard, 32 caractères minimum (un gestionnaire de mots de passe sait la générer). Tu n'auras jamais à la taper.

Le mot de passe se choisit à la première connexion.

### 7. Mettre en ligne (Vercel)
1. **Add New > Project**, puis importe le dépôt créé à l'étape 1.
2. Dans **Environment Variables**, ajoute les 10 valeurs.
3. Clique sur **Deploy**.

Si le déploiement échoue avec « Invalid environment variables », le message indique la valeur manquante ou trop courte. Corrige-la, puis relance avec **Redeploy**.

### 8. Choisir ton mot de passe
**Fais-le tout de suite après la mise en ligne.** Ouvre l'adresse de ton appli, entre ton identifiant et choisis un mot de passe d'au moins 12 caractères. Tant que ce n'est pas fait, une personne qui connaît ton identifiant pourrait le choisir à ta place.

### 9. L'installer sur ton téléphone (Android)
Ouvre l'adresse de ton appli dans Chrome, connecte-toi, puis menu **⋮ > Ajouter à l'écran d'accueil**. L'appli apparaît ensuite dans le menu **Partager** d'Instagram et des autres applis.

Sur iPhone, l'appli s'utilise dans le navigateur : copie le lien de la recette dans **Nouvelle recette**.

## Bon à savoir
- **L'IA peut se tromper.** Vérifie les quantités, surtout sur les recettes étrangères. En cas de doute, l'appli ajoute l'étiquette « à vérifier ».
- **Une page écrite à la main** est enregistrée avec sa photo, mais à compléter toi-même.
- **Beaucoup de publications ne contiennent pas la recette** (« recette en commentaire », vidéo seule). La fiche reste alors vide.
- **Le contenu des recettes et les photos importées sont envoyés à Groq** pour être lus.
- **Mot de passe oublié, ou à changer** : clique sur « Mot de passe oublié ? » sur la page de connexion. Le lien reçu par email est valable 30 minutes. Tous tes appareils sont ensuite déconnectés.
- **Pas de sauvegarde automatique** : si une recette est supprimée, elle est perdue.

## Lancer l'appli sur un ordinateur (facultatif)
Il faut Node.js et pnpm. Copie `.env.example` en `.env`, remplis-le, puis :

```
pnpm install
pnpm db:migrate
pnpm dev
```
