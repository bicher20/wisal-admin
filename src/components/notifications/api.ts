import type { DeliveryStatus } from '@/components/emails/api';

/** Contrat de l'API des notifications de l'équipe (/api/admin/team-notifications). */
export const TEAM_CATEGORIES = ['new_lead', 'overdue_callback', 'chat_message', 'daily_summary', 'map_quota', 'email_quota', 'weekly_report', 'backup_alert', 'moderation_queue', 'system_alert', 'payment_refund'] as const;
export type TeamCategory = (typeof TEAM_CATEGORIES)[number];
export const CATEGORY_LABELS: Record<TeamCategory, string> = {
  new_lead: 'Nouveaux leads',
  overdue_callback: 'Rappels en retard',
  chat_message: 'Messages du chat',
  daily_summary: 'Résumé quotidien',
  map_quota: 'Quota des cartes Google',
  email_quota: 'Plafond d’envoi des e-mails',
  weekly_report: 'Rapport hebdomadaire',
  backup_alert: 'Alertes de sauvegarde',
  moderation_queue: 'Modération et vérifications',
  system_alert: 'Alertes techniques',
  payment_refund: 'Remboursements à examiner',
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
  status: DeliveryStatus;
  attempts: number;
  maxAttempts: number;
  providerId: string | null;
  lastError: string | null;
  isTest: boolean;
  sentAt: string | null;
  lastAttemptAt: string | null;
  createdAt: string;
};
