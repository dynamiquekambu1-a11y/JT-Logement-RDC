// City -> province (South Africa's 9 provinces). Used for SEO titles/descriptions only; no database change.
export const PROVINCES = ['Gauteng', 'Western Cape', 'KwaZulu-Natal', 'Eastern Cape', 'Free State', 'Limpopo', 'Mpumalanga', 'North West', 'Northern Cape'] as const
export const CITY_PROVINCE: Record<string, (typeof PROVINCES)[number]> = {
  johannesburg: 'Gauteng', pretoria: 'Gauteng', soweto: 'Gauteng', sandton: 'Gauteng', midrand: 'Gauteng',
  'cape town': 'Western Cape', stellenbosch: 'Western Cape', bellville: 'Western Cape',
  durban: 'KwaZulu-Natal', pietermaritzburg: 'KwaZulu-Natal',
  gqeberha: 'Eastern Cape', 'port elizabeth': 'Eastern Cape', makhanda: 'Eastern Cape', grahamstown: 'Eastern Cape', 'east london': 'Eastern Cape', mthatha: 'Eastern Cape',
  bloemfontein: 'Free State', 'qwaqwa': 'Free State',
  polokwane: 'Limpopo', sovenga: 'Limpopo',
  mbombela: 'Mpumalanga', nelspruit: 'Mpumalanga',
  potchefstroom: 'North West', mahikeng: 'North West', mafikeng: 'North West', 'vanderbijlpark': 'Gauteng',
  kimberley: 'Northern Cape', upington: 'Northern Cape',
}
export const provinceOf = (city?: string | null) => (city ? CITY_PROVINCE[city.trim().toLowerCase()] : undefined)
