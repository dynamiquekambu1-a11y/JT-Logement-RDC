export const SITE_NAME = 'JT-Logement-RDC'
export const SUPPORT_EMAIL = 'contact@jt-logement-rdc.cd'
export const SITE_URL = ((import.meta.env.VITE_SITE_URL as string | undefined) || 'https://jt-logement-rdc.vercel.app').replace(/\/$/, '')

// Tarifs de la plateforme (en USD, comme les loyers à Kinshasa)
// 2 publications gratuites PAR COMPTE, pour toute la durée de vie du compte (jamais réinitialisées).
export const PRICES = { publication: 5, unlock: 1, listingDays: 30, freeListings: 2, currency: 'USD' } as const

export const PROPERTY_TYPES = ['Chambre simple', 'Chambre partagée', 'Appartement', 'Maison', 'Studio', 'Résidence'] as const

// Province couverte par l'application : Kinshasa (RDC), avec ses 4 districts et ses 24 communes.
export const PROVINCE = 'Kinshasa' as const

export const DISTRICTS = {
  Lukunga: ['Gombe', 'Barumbu', 'Kinshasa', 'Lingwala', 'Kintambo', 'Ngaliema', 'Mont-Ngafula'],
  Funa: ['Bandalungwa', 'Kasa-Vubu', 'Kalamu', 'Ngiri-Ngiri', 'Bumbu', 'Makala', 'Selembao'],
  'Mont-Amba': ['Lemba', 'Ngaba', 'Matete', 'Limete', 'Kisenso'],
  Tshangu: ['Kimbanseke', 'Maluku', 'Masina', "N'Djili", "N'Sele"],
} as const

export type DistrictName = keyof typeof DISTRICTS

export const COMMUNES: string[] = Object.values(DISTRICTS).flat()
export const DISTRICT_OF: Record<string, DistrictName> = Object.fromEntries(
  (Object.entries(DISTRICTS) as [DistrictName, readonly string[]][]).flatMap(([d, list]) => list.map((c) => [c, d])),
)

// Quartiers connus de chaque commune (suggestions pour l'autocomplétion — la saisie reste libre).
export const QUARTIERS: Record<string, string[]> = {
  Gombe: ['Golf', 'Socimat', 'Croix-Rouge', 'Cliniques', 'Boulevard du 30 Juin', 'Avenue de la Justice'],
  Barumbu: ['Grand Marché', 'Rue du Marché', 'Mbuku', 'Avenue Kabambare'],
  Kinshasa: ['Mpolo', 'Aketi', 'Kato', 'Kabambare', 'Kinshasa Centre'],
  Lingwala: ['Plateau', 'Avenue Kasa-Vubu', 'Rue des Écoles', 'Lingwala'],
  Kintambo: ['Joli-Parc', 'Kintambo Magasin', 'Avenue Bongolo', 'Camp Kintambo'],
  Ngaliema: ['Ma Campagne', 'Binza Météo', 'Binza Delvaux', 'Mont Fleury', 'Mpila', 'UPN', 'Kimpwanza'],
  'Mont-Ngafula': ['Matadi-Mayo', 'Mitendi', 'Kimwenza', 'Sebe', 'Cité Verte', 'Mont-Ngafula'],
  Bandalungwa: ['Adoula', 'Saïo', 'Kutu', 'Kimbangu', 'Bandal'],
  'Kasa-Vubu': ['Camp Kasa-Vubu', 'Lubumbashi', 'Kimbangu', 'Kasa-Vubu'],
  Kalamu: ['Matonge', 'Yolo Sud', 'Yolo Nord', 'Immo Congo', 'Kauka', 'Kalamu'],
  'Ngiri-Ngiri': ['Ngiri-Ngiri', 'Wenze', 'Saïo', 'Kimbangu'],
  Bumbu: ['Mbeli', 'Kemba', 'Nkolo', 'Bumbu'],
  Makala: ['Makala', 'Camp Luka', 'Kavuvu', 'Lemba-Makala'],
  Selembao: ['Selembao', 'Ngafani', 'Cité Verte', 'Selembao Haut'],
  Lemba: ['Terminus', 'Super Lemba', 'Righini', 'UNIKIN', 'RTC', 'Lemba'],
  Ngaba: ['Ngaba', 'Salongo', 'Kianza', 'Ngaba Centre'],
  Matete: ['Matete', 'Deba', 'Tomba', 'Marché de Matete'],
  Limete: ['Industriel', 'Résidentiel', 'Kingabwa', 'Mombele', '7e Rue', 'Limete'],
  Kisenso: ['Kisenso', 'Ngomba', 'Kianza', 'Kisenso Centre'],
  Kimbanseke: ['Kimbanseke', 'Mikonga', 'Masikita', 'Kimbanseke Centre'],
  Maluku: ['Maluku', 'Menkao', 'Kimpoko', 'Maluku Centre'],
  Masina: ['Sans-Fil', 'Petro Congo', 'Cité Pumbu', 'Quartier 7', 'Marché de la Liberté'],
  "N'Djili": ['Ndjili Brasserie', 'Quartier 1', 'Quartier 7', 'Aéroport', "N'Djili"],
  "N'Sele": ['Nsele', 'Kinkole', 'Buma', "N'Sele"],
}

// Points de repère fréquents à Kinshasa (remplace la liste des universités sud-africaines)
export const LANDMARKS = [
  'Université de Kinshasa (UNIKIN)',
  'Université Protestante au Congo (UPC)',
  'Université Pédagogique Nationale (UPN)',
  'Université Catholique du Congo (UCC)',
  'Institut Supérieur de Commerce de Kinshasa (ISC)',
  'Marché Central de Kinshasa',
  'Marché de la Liberté (Masina)',
  'Grand Hôtel de Kinshasa',
  'Aéroport International de N\'Djili',
  'Port de Beach Ngobila',
  'Stade des Martyrs',
  'Stade Tata Raphaël',
  'Boulevard du 30 Juin',
  'Boulevard Lumumba',
  'Centre-ville Gombe',
] as const

// Coordonnées Mobile Money affichées sur la page de paiement (à configurer dans les variables d'environnement).
const env = import.meta.env
export const PAYMENT_NUMBERS = [
  { name: 'Airtel Money', number: String(env.VITE_PAYMENT_AIRTEL ?? '').trim() },
  { name: 'Orange Money', number: String(env.VITE_PAYMENT_ORANGE ?? '').trim() },
  { name: 'M-Pesa (Vodacom)', number: String(env.VITE_PAYMENT_MPESA ?? '').trim() },
].filter((x) => x.number)
export const PAYMENT_WHATSAPP = String(env.VITE_PAYMENT_WHATSAPP ?? '').trim()
export const PAYMENT_HOLDER = String(env.VITE_PAYMENT_HOLDER ?? 'JT-Logement-RDC').trim()
