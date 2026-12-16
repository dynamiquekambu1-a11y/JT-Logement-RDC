# Activer les vrais paiements (compte bancaire réel, déblocage automatique)

Le site utilise **PayFast** (Afrique du Sud). Quand un étudiant paie R50 ou un propriétaire R150, PayFast envoie une confirmation
signée à notre serveur (webhook). Le serveur vérifie la signature, le montant et l'identité du paiement, puis débloque
**automatiquement** — aucune confirmation manuelle.

## Étapes
1. Créez un compte marchand sur https://www.payfast.co.za (Sign up → Business/Individual).
2. Liez votre **compte bancaire réel** (relevé + pièce d'identité demandés par PayFast). Les paiements (cartes, Instant EFT, etc.) y sont versés.
3. Dans PayFast : Settings → Integration → notez **Merchant ID**, **Merchant Key**, et définissez une **Passphrase** (obligatoire pour la sécurité).
4. Dans Supabase → Edge Functions → Secrets, ajoutez :
   - `PAYFAST_MODE` = `live`
   - `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY`, `PAYFAST_PASSPHRASE`
   - `SITE_URL` = l'adresse Vercel du site (ex. https://votre-site.vercel.app)
5. URL du webhook (déjà utilisée par le code) : `https://bpoziffeyyznryzovlae.supabase.co/functions/v1/payfast-itn`
6. Testez avec un vrai paiement de R50 : le déblocage doit apparaître en quelques secondes.

Ne partagez jamais ces clés dans un chat ni dans GitHub.
Tant que `PAYFAST_MODE` n'est pas `live`, le site reste en mode test (bac à sable) : aucun vrai argent.
