import { COMMUNES, DISTRICT_OF, PROVINCE, type DistrictName } from './config'

// Province : Kinshasa (RDC). Les annonces sont situées dans l'une des 24 communes de Kinshasa.
export const PROVINCES = [PROVINCE] as const

export const provinceOf = (_place?: string | null) => PROVINCE

const lookup = new Map(COMMUNES.map((c) => [c.toLowerCase(), c]))

/** Retrouve le nom officiel d'une commune (insensible à la casse et aux accents approximatifs). */
export const communeOf = (value?: string | null): string | undefined => {
  if (!value) return undefined
  const v = value.trim().toLowerCase().replace(/[’']/g, "'")
  if (lookup.has(v)) return lookup.get(v)
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const hit = COMMUNES.find((c) => norm(c) === norm(v))
  return hit
}

export const districtOf = (commune?: string | null): DistrictName | undefined => {
  const c = communeOf(commune)
  return c ? DISTRICT_OF[c] : undefined
}

/** Groupes { district -> communes } pour les listes déroulantes. */
export const COMMUNE_GROUPS = Object.entries(
  COMMUNES.reduce<Record<string, string[]>>((acc, c) => {
    const d = DISTRICT_OF[c]
    ;(acc[d] ||= []).push(c)
    return acc
  }, {}),
) as [DistrictName, string[]][]
