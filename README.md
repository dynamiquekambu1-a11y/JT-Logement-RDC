# JT-Logement-RDC — Plateforme de logement à Kinshasa (RDC)

Marketplace de logement en français pour la ville-province de **Kinshasa** (République démocratique du Congo). Les propriétaires publient leurs annonces ; les locataires consultent gratuitement et paient **$1** une seule fois par annonce pour débloquer l'adresse exacte, le téléphone et le WhatsApp du propriétaire. Les administrateurs valident les annonces et gèrent utilisateurs, paiements et signalements.

**Règles commerciales**
- **2 publications gratuites par compte propriétaire, pour toute la durée de vie du compte** (jamais réinitialisées : ni par changement de mois, ni par déconnexion/reconnexion, ni par suppression/expiration d'une annonce). Au-delà, la publication coûte **$5 pour 30 jours**.
  - Le quota est suivi dans la table `free_listing_uses` (une ligne par publication gratuite consommée), remplie uniquement par la fonction serveur `submit_free_listing` ; les clients n'ont qu'une lecture de leurs propres lignes. Le compteur `landlord_quota()` renvoie `{ limit: 2, used, remaining }` sans date de réinitialisation (`resets_on: null`).
- Déblocage des coordonnées : **$1** par annonce, à vie.
- Paiement par **Mobile Money** (Airtel Money, Orange Money, M-Pesa) : l'utilisateur paie au numéro affiché, puis un administrateur confirme la réception dans **Admin → Paiements**.
- Les annonces sont contrôlées par un administrateur avant mise en ligne (statuts : brouillon → en attente → en ligne → expirée/suspendue).
- 24 communes de Kinshasa réparties en 4 districts : Lukunga, Funa, Mont-Amba, Tshangu.

**Stack :** React + TypeScript + Vite + Tailwind · Supabase (Postgres, Auth, Storage, RLS) · Vercel ou Render.

## 1. Supabase — projet « JT-Logement-RDC »

1. Créez (ou ouvrez) le projet Supabase nommé **JT-Logement-RDC**.
2. Dans **SQL Editor**, exécutez les migrations **dans l'ordre** (fichiers dans `supabase/migrations/`) :
   - `001_schema.sql` — tables, index, RLS, triggers et fonctions de base
   - `002_storage.sql` — bucket `property-images` et règles de stockage
   - `003_seed_demo.sql` — 8 annonces de démonstration à Kinshasa (à supprimer avant lancement : `delete from public.properties where is_demo;`)
   - `004_hardening.sql` — durcissement des droits d'exécution
   - `005_open_signup.sql` — inscription ouverte, comptes actifs immédiatement
   - `006_social_feed.sql` — likes, commentaires, partages, quota gratuit et `submit_free_listing`
   - `007_paiement_manuel.sql` — paiement Mobile Money manuel (`start_manual_payment`, `admin_confirm_payment`, `admin_fail_payment`)
   - `008_owner_super_admin.sql` — propriétaire principal (SUPER ADMIN / OWNER) : publications gratuites illimitées sans paiement, accès admin complet (mécanisme serveur `app_owners` + `is_owner()`)
3. **Authentication → URL Configuration** : renseignez l'URL de votre site (Site URL + Redirect URLs), par exemple `https://jt-logement-rdc.vercel.app` et `http://localhost:5173`.
4. **Propriétaire principal (SUPER ADMIN / OWNER)** : créez d'abord votre compte dans l'application (`/inscription`), puis exécutez dans le SQL Editor :
   - **`supabase/SETUP_OWNER_SUPER_ADMIN.sql`** (e-mail cible : `dynamiquekambu1@gmail.com`, modifiable en tête de script).
   Ce script idempotent enregistre le compte dans `public.app_owners` (clé = UUID Auth), le passe `admin` actif et vérifié. Son quota devient illimité et gratuit, il publie sans jamais passer par le paiement, et il accède à tout `/admin`. Les autres comptes gardent leurs 2 publications gratuites à vie puis 5 USD.
   > Ne modifiez jamais `profiles.role` à la main pour un autre administrateur : le trigger `guard_profile_update` annule les mises à jour de rôle faites depuis l'API, et le compte owner est protégé contre toute rétrogradation.
5. **Expiration quotidienne (optionnel)** : activez `pg_cron`, puis :
   ```sql
   select cron.schedule('expire-listings', '0 2 * * *', 'select public.expire_listings()');
   ```
   Un administrateur peut aussi la lancer depuis **Admin → Paramètres**.

### Mettre à niveau une base Supabase EXISTANTE (ancien schéma)

Si le projet Supabase contient déjà les tables de l'ancienne version sud-africaine (colonnes `city`, `suburb`, `university`, rôles `student`, types de bien en anglais…), **n'exécutez pas** les fichiers `001` → `007` ni `ALL_MIGRATIONS.sql` : exécutez à la place, en une seule fois, dans **SQL Editor → New query** :

- **`supabase/MIGRATION_EXISTING_DB_RDC.sql`**

Ce script unique :
- met à niveau la base **en place**, sans aucune suppression de table ni de données (comptes, annonces, photos, paiements, déblocages, favoris, signalements, notifications et journaux admin conservés) ;
- convertit les rôles `student` → `tenant`, les types de bien anglais → français, et reprend les localisations ; les anciennes annonces hors Kinshasa sont conservées mais passées en brouillon avec un motif à corriger ;
- conserve l'historique des paiements ZAR / PayFast tel quel ; seuls les nouveaux paiements seront en USD / Mobile Money ;
- active le quota à vie (2 publications gratuites par compte, en comptant les annonces déjà publiées gratuitement) ;
- peut être ré-exécuté sans risque (idempotent) et ne contient aucun seed de démonstration.

Après exécution, exécutez ensuite **`supabase/migrations/008_owner_super_admin.sql`** (mécanisme owner), puis **`supabase/SETUP_OWNER_SUPER_ADMIN.sql`** pour accorder les privilèges de propriétaire principal. Rechargez l'application : l'erreur `column "commune" does not exist` disparaît. Les anciennes colonnes (`profiles.university/city/preferred_location`, `properties.city/suburb/university`) restent en place, inutilisées, pour ne rien perdre de l'historique.

### Numéros Mobile Money
Voir `PAYMENT_SETUP.fr.md`. Tant que les variables `VITE_PAYMENT_*` ne sont pas renseignées, la page de paiement affiche la référence à mentionner et invite à contacter le support.

## 2. Lancer en local

```bash
cp .env.example .env   # renseignez VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY et vos numéros Mobile Money
npm install
npm run dev
```

Variables d'environnement (voir `.env.example`) :

| Variable | Rôle |
|---|---|
| `VITE_SUPABASE_URL` | URL du projet Supabase |
| `VITE_SUPABASE_ANON_KEY` | Clé anon/publishable du projet |
| `VITE_SITE_URL` | URL publique du site (SEO, plan de site) |
| `VITE_PAYMENT_HOLDER` | Nom affiché sur le compte Mobile Money |
| `VITE_PAYMENT_AIRTEL` / `VITE_PAYMENT_ORANGE` / `VITE_PAYMENT_MPESA` | Numéros Mobile Money affichés |
| `VITE_PAYMENT_WHATSAPP` | Numéro WhatsApp pour envoyer le reçu (format international, ex. `243812345678`) |
| `VITE_GA_MEASUREMENT_ID` | Optionnel — ID Google Analytics 4 (`G-XXXXXXXXXX`) |

## 3. Déployer

**Vercel :** importez le dépôt, ajoutez les variables `VITE_*`, build `npm run build`, dossier de sortie `dist` (`vercel.json` gère le routage, les en-têtes de sécurité et `/sitemap.xml`). Guide détaillé : [`DEPLOIEMENT_VERCEL.md`](DEPLOIEMENT_VERCEL.md).
**Render :** New → Blueprint (utilise `render.yaml`), renseignez les variables `VITE_*`.

N'oubliez pas d'ajouter l'URL de production dans Supabase → Authentication → URL Configuration.

## 4. Comptes et espaces

| Espace | URL | Rôle |
|---|---|---|
| Public | `/`, `/annonces`, `/annonce/:id`, `/proprietaires`, `/comment-ca-marche`, `/legal/...` | tous |
| Espace propriétaire | `/proprietaire`, `/proprietaire/annonces` | `landlord` (+ compte `owner`) |
| Espace locataire | `/locataire`, `/locataire/favoris`, `/locataire/debloques`, `/locataire/achats` | `tenant` |
| Administration | `/admin` (`annonces`, `utilisateurs`, `paiements`, `signalements`, `parametres`) | `admin` (dont `owner`) |
| Paiement | `/paiement/publication/:id`, `/paiement/unlock/:id`, `/paiement/retour` | `landlord` / `tenant` |

## 5. Parcours paiement Mobile Money

1. Le propriétaire crée son annonce (photos, coordonnées privées). S'il lui reste une publication gratuite (2 au maximum par compte, à vie), il clique sur **Publier gratuitement** (`submit_free_listing`). Chaque publication gratuite consommée est enregistrée définitivement ; après la 2e, le bouton gratuit disparaît et le paiement devient obligatoire. Si l'API est appelée directement, la base répond `FREE_LIMIT_REACHED`.
2. Sinon, le locataire (déblocage) ou le propriétaire (publication) clique sur **Payer**. L'application appelle `start_manual_payment` et crée un paiement `pending`.
3. La page `/paiement/retour` affiche le montant, un numéro Mobile Money et une **référence** à mentionner dans le motif du transfert. Elle vérifie automatiquement le statut toutes les 4 secondes.
4. L'administrateur vérifie la réception sur son compte puis clique sur **Confirmer** dans **Admin → Paiements** (`admin_confirm_payment`) :
   - publication → l'annonce passe « en attente de validation » et les admins reçoivent une notification ;
   - déblocage → les coordonnées sont débloquées immédiatement pour le locataire.
5. En cas de problème, l'admin peut marquer le paiement **Échoué** (`admin_fail_payment`) ou **Rembourser** un paiement payé (`admin_refund_payment`).

## 6. Sécurité

- Toutes les tables sont protégées par RLS ; les coordonnées privées (`property_private`) ne sont lisibles que par le propriétaire, un administrateur ou un locataire ayant débloqué l'annonce.
- Les écritures sensibles passent par des fonctions `SECURITY DEFINER` qui vérifient le rôle et l'appartenance.
- Les prix ($5 / $1) sont fixés côté serveur dans la base.
- Ne committez jamais votre fichier `.env` ni vos clés secrètes.
