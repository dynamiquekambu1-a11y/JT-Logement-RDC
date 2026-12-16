export type Role = 'landlord' | 'tenant' | 'admin'
export type ListingStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'active' | 'expired' | 'suspended'
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded'

export interface Profile {
  id: string
  role: Role
  full_name: string
  email: string | null
  phone: string | null
  whatsapp: string | null
  commune: string | null
  preferred_area: string | null
  status: 'active' | 'suspended' | 'pending_verification'
  verified: boolean
  created_at: string
}

export interface PropertyImage { id?: string; url: string; position: number; storage_path?: string | null }

export interface Property {
  id: string
  landlord_id: string | null
  title: string
  property_type: string
  monthly_rent: number
  currency?: string
  province?: string
  commune: string
  quartier: string
  landmark: string | null
  bedrooms: number
  bathrooms: number
  furnished: boolean
  available_from: string | null
  description: string
  status: ListingStatus
  reject_reason: string | null
  views: number
  likes: number
  is_demo: boolean
  author_name: string | null
  comments: number
  shares: number
  is_free: boolean
  published_at: string | null
  expires_at: string | null
  created_at: string
  property_images?: PropertyImage[]
}

export interface PrivateInfo { property_id: string; exact_address: string; phone: string; whatsapp: string }

export interface Payment {
  id: string
  user_id: string
  type: 'publication' | 'unlock'
  property_id: string | null
  amount: number
  currency?: string
  status: PaymentStatus
  provider?: string
  provider_ref: string | null
  payer_phone?: string | null
  created_at: string
  paid_at: string | null
  properties?: { title: string } | null
  profiles?: { full_name: string; email: string | null } | null
}

export interface Notification { id: string; title: string; body: string | null; link: string | null; read: boolean; created_at: string }

export interface PostComment { id: string; property_id: string; user_id: string; author_name: string; body: string; created_at: string }
