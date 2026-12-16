export const PRICES = { publication: 150, unlock: 50, listingDays: 30 } as const
export const PROPERTY_TYPES = ['Single room', 'Shared room', 'Apartment', 'House', 'Student residence', 'Bachelor room'] as const
export const CITIES = [
  'Johannesburg', 'Pretoria', 'Cape Town', 'Durban', 'Pietermaritzburg', 'Bloemfontein', 'Gqeberha',
  'Stellenbosch', 'Potchefstroom', 'Makhanda', 'Polokwane', 'Mbombela', 'East London', 'Kimberley',
]
export const UNIVERSITIES = [
  'University of Cape Town', 'Stellenbosch University', 'University of the Witwatersrand', 'University of Pretoria',
  'University of Johannesburg', 'UKZN', 'Durban University of Technology', 'University of the Free State',
  'Nelson Mandela University', 'North-West University', 'Rhodes University', 'University of the Western Cape',
  'Tshwane University of Technology', 'Cape Peninsula University of Technology', 'University of Limpopo',
]
export const SITE_NAME = 'JT Property Rentals'
export const SUPPORT_EMAIL = 'support@jtpropertyrentals.co.za'
export const SITE_URL = ((import.meta.env.VITE_SITE_URL as string | undefined) || 'https://jt-property-rentals.vercel.app').replace(/\/$/, '')
