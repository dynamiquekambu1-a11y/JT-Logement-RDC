# Déployer JT-Logement-RDC sur Vercel

Ce guide donne les réglages exacts du projet Vercel pour publier le site.
Le fichier `vercel.json` à la racine applique déjà le build, le routage SPA, `/sitemap.xml` et les en-têtes de sécurité.

## 1. Importer le dépôt

1. Vercel Dashboard → **Add New… → Project**.
2. Importer le dépôt GitHub `dynamiquekambu1-a11y/JT-Logement-RDC`.
3. Si Vercel ne lit pas `vercel.json` (paramètres détectés automatiquement), saisir manuellement :

| Réglage Vercel | Valeur |
|---|---|
| Framework Preset | **Vite** |
| Root Directory | `.` (racine) |
| Install Command | `npm install` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Node.js Version | **20.x** (`engines` dans `package.json`) |
| Environment Variables | voir §2 |

> `vercel.json` déclare `framework`, `installCommand`, `buildCommand`, `outputDirectory`, la fonction `api/sitemap.js` (512 Mo, 30 s) et les en-têtes de sécurité. Les valeurs du tableau servent de contrôle dans **Settings → General / Build & Development Settings**.

## 2. Variables d'environnement (Settings → Environment Variables)

À ajouter pour **Production** (et **Preview** si vous voulez tester les branches). Les variables `VITE_*` sont intégrées au build : après toute modification, **redéployer**.

| Nom | Valeur | Obligatoire |
|---|---|---|
| `VITE_SUPABASE_URL` | `https://chuyitjyphppkuzzchxd.supabase.co` | Oui |
| `VITE_SUPABASE_ANON_KEY` | clé anon / publishable du projet Supabase | Oui |
| `VITE_SITE_URL` | URL publique finale, ex. `https://jt-logement-rdc.vercel.app` (ou votre domaine personnalisé, sans `/` final) | Oui |
| `VITE_PAYMENT_HOLDER` | nom affiché comme bénéficiaire, ex. `JT-Logement-RDC` | Oui |
| `VITE_PAYMENT_AIRTEL` | numéro Airtel Money (format ex. `2438XXXXXXXX`) | Recommandé |
| `VITE_PAYMENT_ORANGE` | numéro Orange Money | Recommandé |
| `VITE_PAYMENT_MPESA` | numéro M-Pesa (Vodacom) | Recommandé |
| `VITE_PAYMENT_WHATSAPP` | WhatsApp de réception des reçus (`2438XXXXXXXX`, sans espaces ni `+`) | Recommandé |
| `VITE_GA_MEASUREMENT_ID` | ID Google Analytics 4, ex. `G-XXXXXXX` | Facultatif |

Notes :
- `api/sitemap.js` (fonction serverless) lit `VITE_SITE_URL`, `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` côté serveur : ces trois variables doivent donc être définies dans Vercel.
- Tant que les numéros Mobile Money sont vides, la page de paiement affiche le message de repli « numéros pas encore configurés » (aucun plantage).
- Ne jamais mettre la clé `service_role` dans une variable `VITE_*` : tout ce qui commence par `VITE_` est visible dans le navigateur. Seule la clé anon/publishable doit être utilisée.

## 3. Configuration Supabase Auth pour la production

Dans Supabase → **Authentication → URL Configuration** :

- **Site URL** : `https://jt-logement-rdc.vercel.app` (ou votre domaine personnalisé)
- **Redirect URLs** :
  - `https://jt-logement-rdc.vercel.app/**`
  - `http://localhost:5173/**` (développement local)
  - si vous testez les aperçus Vercel : `https://*-dynamiquekambu1-a11y.vercel.app/**`

Sans cela, le lien « Mot de passe oublié » (`/reinitialiser-mot-de-passe`) redirige vers la mauvaise adresse.

## 4. Publier

- **Git** : chaque `git push` sur `main` déclenche un déploiement de production.
- **CLI** (optionnel) :
  ```bash
  npm i -g vercel
  vercel login
  vercel          # aperçu
  vercel --prod   # production
  ```
- **Déploiement manuel** sans Git : `vercel --prod` depuis la racine du projet.

Ne pas lancer `vercel --prod` sans avoir ajouté les variables d'environnement de l'étape 2, sinon le site déployé n'aura pas de connexion Supabase.

## 5. Domaine personnalisé (facultatif)

Vercel → **Settings → Domains** → ajouter le domaine (ex. `jt-logement-rdc.cd`), suivre les instructions DNS, puis :
- mettre `VITE_SITE_URL` à jour avec ce domaine et redéployer ;
- mettre à jour Site URL / Redirect URLs dans Supabase ;
- vérifier `index.html` (`og:image`) et le sitemap : `https://<domaine>/sitemap.xml`.

## 6. Vérifications après déploiement

1. `https://<domaine>/` s'affiche en français, les annonces se chargent (ou état vide « Aucune annonce trouvée » si aucune annonce active).
2. Les routes directes fonctionnent (rechargement de `/annonces`, `/connexion`, `/proprietaire`) grâce à la réécriture SPA de `vercel.json`.
3. `https://<domaine>/sitemap.xml` renvoie du XML (200) et non la page HTML.
4. `https://<domaine>/api/sitemap` renvoie aussi du XML.
5. Inscription/connexion d'un compte de test → redirection vers `/proprietaire` ou `/locataire`.
6. En-têtes de sécurité présents (`curl -I https://<domaine>/` → `x-content-type-options: nosniff`, `x-frame-options: SAMEORIGIN`).
7. Images publiques chargées depuis Supabase Storage (`https://chuyitjyphppkuzzchxd.supabase.co/storage/v1/object/public/property-images/...`).

## 7. Points de vigilance

- Les variables `VITE_*` sont figées au moment du build : après un changement de variable, faire **Redeploy** (sans cache si nécessaire).
- Le build Vite mesure ~966 Ko de JS (avertissement de taille de chunk, non bloquant).
- Les fonctions utilisent la région par défaut de Vercel (`iad1`). Pour les rapprocher des utilisateurs de Kinshasa, choisir une région unique plus proche (ex. `cdg1` Paris ou `jnb1` Johannesburg) dans **Settings → Functions → Function Region** (n'affecte que `api/sitemap.js`, les fichiers statiques passent par le CDN).
- Penser à supprimer les comptes et annonces de test QA avant l'ouverture publique (voir le rapport de pré-déploiement).
