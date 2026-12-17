/** Contrat de l'API des notifications de l'équipe (/api/admin/team-notifications). */
export const TEAM_CATEGORIES = ['new_lead', 'overdue_callback', 'chat_message', 'daily_summary'] as const;
export type TeamCategory = (typeof TEAM_CATEGORIES)[number];
export const CATEGORY_LABELS: Record<TeamCategory, string> = {
  new_lead: 'Nouveaux leads',
  overdue_callback: 'Rappels en retard',
  chat_message: 'Messages du chat',
  daily_summary: 'Résumé quotidien',
};
export type CategorySetting = { category: TeamCategory; label: string; enabled: boolean; recipients: string[] };
export type ConfigWarning = { category: TeamCategory; label: string; reason: 'disabled' | 'no_recipients'; message: string };
export type SettingsResponse = { categories: CategorySetting[]; warnings: ConfigWarning[] };
export type FeedItem = {
  id: string;
  category: TeamCategory;
  title: string;
  summary: string | null;
  link: string | null;
  payload: Record<string, unknown>;
  emailOutcome: 'sent' | 'skipped_disabled' | 'skipped_no_recipients';
  createdAt: string;
  readAt: string | null;
  read: boolean;
};
export type Delivery = {
  id: string;
  category: TeamCategory | null;
  template: string;
  recipients: string[];
  subject: string;
  status: 'queued' | 'sent' | 'failed';
  attempts: number;
  maxAttempts: number;
  providerId: string | null;
  lastError: string | null;
  isTest: boolean;
  sentAt: string | null;
  lastAttemptAt: string | null;
  createdAt: string;
};
