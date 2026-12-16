// Traduction en français des messages techniques (Supabase Auth, PostgREST, réseau)
// afin qu'aucun message anglais brut n'apparaisse dans l'interface.

const RULES: [RegExp, string][] = [
  [/invalid login credentials/i, 'E-mail ou mot de passe incorrect.'],
  [/user already registered|already been registered|email address.*already|a user with this email/i, 'Un compte existe déjà avec cet e-mail.'],
  [/email not confirmed/i, 'Veuillez confirmer votre e-mail avant de vous connecter.'],
  [/new password should be different/i, "Le nouveau mot de passe doit être différent de l'ancien."],
  [/password should be at least|password.*too short/i, 'Le mot de passe doit contenir au moins 8 caractères.'],
  [/weak.?password/i, 'Le mot de passe est trop faible. Choisissez-en un plus complexe.'],
  [/unable to validate email|invalid email|email address.*invalid|invalid format/i, 'Adresse e-mail invalide.'],
  [/auth session missing|session.*missing/i, 'Votre session a expiré. Veuillez vous reconnecter.'],
  [/jwt expired|token.*expired/i, 'Votre session a expiré. Veuillez vous reconnecter.'],
  [/invalid.*token|refresh token/i, "Votre session n'est plus valide. Veuillez vous reconnecter."],
  [/rate limit|too many requests|over_email_send_rate_limit|security purposes|for security reasons/i, 'Trop de tentatives. Veuillez patienter quelques minutes avant de réessayer.'],
  [/signups? not allowed|signup.*disabled/i, 'Les inscriptions sont momentanément désactivées.'],
  [/database error saving new user/i, 'Impossible de créer le compte pour le moment. Veuillez réessayer.'],
  [/email link is invalid or has expired|otp.*expired|link.*expired/i, "Ce lien a expiré ou n'est plus valide."],
  [/failed to fetch|networkerror|load failed|fetch failed|network request failed/i, 'Impossible de joindre le serveur. Vérifiez votre connexion Internet puis réessayez.'],
  [/timeout|timed out/i, 'Le serveur met trop de temps à répondre. Veuillez réessayer.'],
  [/free_limit_reached/i, 'Vous avez utilisé vos publications gratuites.'],
  [/properties_monthly_rent_check/i, 'Le loyer mensuel doit être supérieur à 0.'],
  [/properties_property_type_check/i, 'Type de bien invalide.'],
  [/properties_commune_check/i, 'Veuillez choisir une commune de Kinshasa.'],
  [/\b4 photos\b/i, 'Une annonce contient au maximum 4 photos.'],
  [/payload too large|maximum allowed size|exceeded the maximum/i, 'Le fichier est trop volumineux (10 Mo maximum).'],
  [/mime type|invalid.*file type/i, 'Format de fichier non autorisé (JPG, PNG ou WebP uniquement).'],
  [/forbidden/i, 'Action réservée aux administrateurs.'],
  [/row-level security|row level security/i, "Vous n'avez pas l'autorisation d'effectuer cette action."],
  [/permission denied/i, "Vous n'avez pas l'autorisation d'effectuer cette action."],
  [/duplicate key|already exists/i, 'Cette opération a déjà été effectuée.'],
]

// Un message déjà rédigé en français (accents, guillemets français, mots français courants)
// est affiché tel quel. Les mots choisis n'existent pas en anglais technique.
const FRENCH_HINT = /[àâçéèêëîïôùûüœ]|«|»/i
const FRENCH_WORDS = /\b(cette|annonce|introuvable|disponible|vous|votre|vos|veuillez|réessayer|erreur|requête|invalide|impossible|seuls?|locataires?|propriétaires?|paiement|déjà|traité|traitée|supprimée|refusée|autorisée|obligatoire|doit|doivent|connecter|réinitialiser|expirée|n'est|appartient|compte|créé|existante?)\b/i

export function frError(err: unknown, fallback = 'Une erreur est survenue. Veuillez réessayer.'): string {
  let msg = ''
  if (typeof err === 'string') msg = err
  else if (err && typeof err === 'object' && 'message' in err) msg = String((err as { message?: unknown }).message ?? '')
  msg = msg.trim()
  if (!msg) return fallback
  for (const [re, fr] of RULES) if (re.test(msg)) return fr
  if (FRENCH_HINT.test(msg) || FRENCH_WORDS.test(msg)) return msg
  return fallback
}
