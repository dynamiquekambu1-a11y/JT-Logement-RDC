# Paiement Mobile Money — guide de configuration

JT-Logement-RDC encaisse ses frais par **Mobile Money** (Airtel Money, Orange Money, M-Pesa). Aucune passerelle de paiement n'est nécessaire : l'utilisateur transfère le montant sur un numéro de la plateforme, puis un administrateur confirme la réception dans son tableau de bord.

## Tarifs
| Objet | Montant | Durée |
|---|---|---|
| Publication d'une annonce | **$5** | 30 jours en ligne après validation |
| Publications gratuites | **0 $** | 2 par compte **au total, à vie** (jamais réinitialisées) |
| Déblocage des coordonnées d'une annonce | **$1** | à vie, par annonce |

Les montants sont fixés dans la base de données (fonction `start_manual_payment`) : le navigateur ne peut pas les modifier.

## 1. Renseigner vos numéros (côté site)

Dans les variables d'environnement de votre hébergement (Vercel/Render) ou dans `.env` en local :

```env
VITE_PAYMENT_HOLDER=JT-Logement-RDC
VITE_PAYMENT_AIRTEL=+243 99 000 0000
VITE_PAYMENT_ORANGE=+243 89 000 0000
VITE_PAYMENT_MPESA=+243 81 000 0000
VITE_PAYMENT_WHATSAPP=243990000000
```

- Seuls les numéros renseignés s'affichent sur la page de paiement.
- `VITE_PAYMENT_WHATSAPP` ajoute un bouton « Envoyer le reçu sur WhatsApp » (le client envoie lui-même sa capture d'écran).
- Tant qu'aucun numéro n'est renseigné, la page invite l'utilisateur à contacter le support avec sa référence.

## 2. Comment se déroule un paiement

1. L'utilisateur clique sur **Payer** : un paiement `pending` est créé avec un identifiant.
2. La page `/paiement/retour?pid=...` affiche :
   - le **montant** ($5 ou $1) ;
   - une **référence** courte (8 premiers caractères de l'identifiant du paiement, en majuscules) ;
   - les numéros Mobile Money et le nom du bénéficiaire ;
   - le bouton WhatsApp pour envoyer le reçu.
3. L'utilisateur envoie le montant et **indique la référence dans le motif** du transfert.
4. La page vérifie le statut toutes les 4 secondes et se met à jour seule dès la confirmation.

## 3. Confirmer un paiement (administrateur)

1. Connectez-vous avec un compte `admin`, allez dans **Admin → Paiements**.
2. Un bandeau signale les paiements **en attente**. Vérifiez que le montant et la référence correspondent bien à une réception réelle sur votre compte Airtel/Orange/M-Pesa.
3. Cliquez sur **Confirmer** (`admin_confirm_payment`). Vous pouvez saisir la référence de la transaction Mobile Money (facultatif).
   - **Publication :** l'annonce passe en « En attente » pour validation par un admin.
   - **Déblocage :** les coordonnées sont immédiatement visibles pour le locataire (et dans « Logements débloqués »).
4. Si le paiement n'a pas été reçu : cliquez sur **Échouer** (`admin_fail_payment`). L'utilisateur pourra réessayer.
5. Pour rembourser un paiement déjà payé : **Rembourser** (`admin_refund_payment`). Un déblocage remboursé est révoqué. Pensez à renvoyer réellement l'argent par Mobile Money.

## 4. Passage futur à une passerelle automatique

Lorsque vous disposerez d'un compte marchand (par exemple Airtel Money Business, Orange Money API, M-Pesa, FlexPay, CinetPay…), il suffira de :
- ajouter une fonction Edge Supabase de webhook qui reçoit la confirmation du fournisseur ;
- y appeler `admin_confirm_payment` (ou une fonction équivalente exécutée avec la clé `service_role`).

Le reste de l'application (table `payments`, déblocages, notifications) reste inchangé.

## 5. Vérifications avant lancement
- [ ] Les migrations `001` à `007` sont exécutées dans l'ordre.
- [ ] Les variables `VITE_PAYMENT_*` sont renseignées.
- [ ] Un compte admin existe (`update public.profiles set role='admin' where email='...';`).
- [ ] Les annonces de démonstration sont supprimées : `delete from public.properties where is_demo;`
- [ ] Un test complet a été fait : créer une annonce → publier (gratuit ou payant) → confirmer le paiement → approuver l'annonce → débloquer avec un compte locataire → confirmer le déblocage.
