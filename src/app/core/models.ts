export type UserRole = 'admin' | 'user';

export interface Profile {
  id: string;
  role: UserRole;
  display_name: string | null;
  created_at: string;
}

export interface Calendar {
  id: string;
  admin_id: string;
  title: string;
  year: number;
  connection_code: string;
  welcome_title: string;
  welcome_message: string;
  welcome_signature: string | null;
  welcome_updated_at: string;
  created_at: string;
}

export interface CalendarDay {
  calendar_id: string;
  day_number: number;
  title: string | null;
}

export type DayBlockType = 'text' | 'image' | 'video' | 'youtube';

export interface DayBlock {
  id: string;
  calendar_id: string;
  day_number: number;
  position: number;
  type: DayBlockType;
  text_content: string | null;
  media_path: string | null;
  youtube_url: string | null;
  caption: string | null;
  created_at: string;
}

export interface DayBlockInput {
  id: string;
  type: DayBlockType;
  text_content: string | null;
  media_path: string | null;
  youtube_url: string | null;
  caption: string | null;
}

export interface DayContent {
  day: CalendarDay;
  blocks: DayBlock[];
}

export interface CalendarMember {
  calendar_id: string;
  user_id: string;
  joined_at: string;
  welcome_seen_at: string | null;
}

export interface DayOpen {
  calendar_id: string;
  user_id: string;
  day_number: number;
  opened_at: string;
}

export interface CalendarMemberSummary {
  user_id: string;
  display_name: string | null;
  joined_at: string;
  opened_days: number;
}

export interface AuthSessionState {
  userId: string;
  email: string | null;
}
