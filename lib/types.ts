export type Role = 'admin' | 'organizer' | 'volunteer';

export type VolunteerStatus = 'active' | 'inactive' | 'pending' | 'blacklisted';
export type EventStatus =
  | 'draft'
  | 'pending_review'
  | 'open'
  | 'ongoing'
  | 'finished'
  | 'cancelled'
  | 'rejected';
export type RegStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type AnnouncementLevel = 'info' | 'success' | 'warning';

export type AllowanceType = 'none' | 'fixed' | 'hourly';
export type PayoutMethod = 'wechat' | 'alipay' | 'cash';
export type DisbursementStatus = 'pending' | 'disbursed' | 'confirmed' | 'disputed';

export type KycStatus = 'unverified' | 'pending' | 'verified' | 'rejected';
export type FaceVerifyStatus = 'unverified' | 'passed' | 'failed';
export type OrgType = 'enterprise' | 'club' | 'personal' | 'other';
export type OrgStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface Session {
  uid: string;
  name: string;
  email: string;
  role: Role;
}

export interface EventCategory {
  id: string;
  name: string;
  color: string;
  sort_order: number;
  active: number;
  created_at: string;
}

export interface Organization {
  id: string;
  name: string;
  org_type: OrgType;
  city: string | null;
  contact_name: string;
  contact_phone: string;
  contact_email: string | null;
  license_no: string | null;
  description: string | null;
  owner_user_id: string;
  owner_name?: string;
  owner_kyc_status?: KycStatus;
  status: OrgStatus;
  auto_review_status: 'passed' | 'manual_needed' | 'failed';
  auto_review_note: string | null;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  active_events_count?: number;
  active_capacity_sum?: number;
}

export interface Volunteer {
  id: string;
  user_id?: string | null;
  name: string;
  gender: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  org: string | null;
  title: string | null;
  skills: string[];
  interests: string[];
  status: VolunteerStatus;
  note: string | null;
  joined_at: string | null;
  created_at: string;
  updated_at: string;
  hours?: number;
  events_count?: number;
  kyc_status?: KycStatus;
  real_name?: string | null;
}

export interface VEvent {
  id: string;
  title: string;
  summary: string | null;
  description: string | null;
  category: string;
  location: string | null;
  city: string | null;
  start_at: string;
  end_at: string;
  capacity: number;
  cover_color: string | null;
  status: EventStatus;
  requirements: string | null;
  organizer: string | null;
  owner_user_id: string | null;
  organization_id: string | null;
  organization_name?: string | null;
  require_kyc: number;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  checkin_required: number;
  geofence_enabled: number;
  checkin_lat: number | null;
  checkin_lng: number | null;
  checkin_radius_m: number;
  allowance_type: AllowanceType;
  allowance_amount: number;
  allowance_budget: number;
  allowance_note: string | null;
  allowed_payout_methods: PayoutMethod[];
  created_at: string;
  updated_at: string;
  registered_count?: number;
  occupied_count?: number;
  approved_count?: number;
  checked_in_count?: number;
  pending_count?: number;
  distance_m?: number | null;
}

export interface Registration {
  id: string;
  event_id: string;
  volunteer_id: string;
  status: RegStatus;
  checked_in_at: string | null;
  checked_out_at: string | null;
  hours: number;
  note: string | null;
  payout_method: PayoutMethod | null;
  payout_account_id: string | null;
  reject_reason: string | null;
  no_show: number;
  no_show_at: string | null;
  checkin_lat: number | null;
  checkin_lng: number | null;
  checkin_accuracy: number | null;
  checkin_method: string | null;
  checkout_lat: number | null;
  checkout_lng: number | null;
  checkout_accuracy: number | null;
  checkout_method: string | null;
  suspicious_flag: string | null;
  created_at: string;
  volunteer_name?: string;
  volunteer_phone?: string;
  volunteer_city?: string;
  event_title?: string;
  event_start_at?: string;
  event_end_at?: string;
  event_location?: string;
  event_city?: string;
  event_checkin_required?: number;
  event_geofence_enabled?: number;
  event_checkin_lat?: number | null;
  event_checkin_lng?: number | null;
  event_checkin_radius_m?: number;
  event_allowance_type?: AllowanceType;
  event_allowance_amount?: number;
  disbursement_id?: string | null;
  disbursement_status?: DisbursementStatus | null;
  disbursement_amount?: number | null;
  disburse_note?: string | null;
  volunteer_feedback?: string | null;
}

export interface VolunteerPayoutAccount {
  id: string;
  volunteer_id: string;
  channel: 'wechat' | 'alipay';
  account_no: string;
  account_name: string;
  qr_image_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface AllowanceDisbursementItem {
  registration_id: string;
  volunteer_id: string;
  volunteer_name: string;
  volunteer_phone: string | null;
  hours: number;
  checked_in_at: string | null;
  checked_out_at: string | null;
  channel: PayoutMethod;
  amount: number;
  account_no: string | null;
  account_name: string | null;
  qr_image_url: string | null;
  disbursement_id: string | null;
  status: DisbursementStatus;
  disbursed_by: string | null;
  disbursed_at: string | null;
  disburse_note: string | null;
  volunteer_confirmed_at: string | null;
  volunteer_feedback: string | null;
}

export interface UserNotification {
  id: string;
  user_id: string;
  event_id: string | null;
  type: string;
  title: string;
  body: string;
  channel: string;
  read_at: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_role: string | null;
  actor_name: string | null;
  action: string;
  target_type: string;
  target_id: string;
  reason: string | null;
  ip: string | null;
  payload_json: string | null;
  created_at: string;
}

export interface HoursRecord {
  id: string;
  volunteer_id: string;
  event_id: string | null;
  title: string;
  hours: number;
  date: string;
  type: string;
  note: string | null;
  created_at: string;
  volunteer_name?: string;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  level: AnnouncementLevel;
  pinned: number;
  published: number;
  author: string | null;
  created_at: string;
}

export interface ActivityItem {
  id: string;
  type: string;
  message: string;
  actor: string | null;
  created_at: string;
}

export interface Stats {
  volunteers_total: number;
  volunteers_active: number;
  volunteers_new_this_month: number;
  events_total: number;
  events_open: number;
  events_upcoming: number;
  events_pending_review: number;
  orgs_pending_review: number;
  hours_total: number;
  hours_this_month: number;
  registrations_total: number;
  registrations_pending: number;
  checkins_total: number;
  active_volunteers_this_month: number;
}
