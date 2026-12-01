export type Role = 'admin' | 'organizer' | 'volunteer';

export type VolunteerStatus = 'active' | 'inactive' | 'pending' | 'blacklisted';
export type EventStatus = 'draft' | 'open' | 'ongoing' | 'finished' | 'cancelled';
export type RegStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type AnnouncementLevel = 'info' | 'success' | 'warning';

export interface Session {
  uid: string;
  name: string;
  email: string;
  role: Role;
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
  created_at: string;
  updated_at: string;
  registered_count?: number;
  occupied_count?: number;
  approved_count?: number;
  checked_in_count?: number;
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
  created_at: string;
  volunteer_name?: string;
  volunteer_phone?: string;
  volunteer_city?: string;
  event_title?: string;
  event_start_at?: string;
  event_location?: string;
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
  hours_total: number;
  hours_this_month: number;
  registrations_total: number;
  registrations_pending: number;
  checkins_total: number;
  active_volunteers_this_month: number;
}
