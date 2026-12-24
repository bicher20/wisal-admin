/** Contrat de l'API des automatisations (/api/admin/automations), voir wisal-backend/docs/rubriques/automatisations.md. */
export type Channel = 'email' | 'bell' | 'both' | 'none';
export type RuleGroup = 'business' | 'engagement' | 'quality' | 'ops';

export type ParamField =
  | { key: string; label: string; type: 'number'; min: number; max: number; unit?: string; help?: string; default: number }
  | { key: string; label: string; type: 'boolean'; help?: string; default: boolean }
  | { key: string; label: string; type: 'select'; options: { value: string; label: string }[]; help?: string; default: string }
  | { key: string; label: string; type: 'list'; maxItems: number; help?: string; default: string[] }
  | { key: string; label: string; type: 'text'; maxLength: number; help?: string; default: string };

export type RuleConfig = { key: string; enabled: boolean; channel: Channel; params: Record<string, unknown>; bellTitle: string; bellBody: string; customized: boolean };

export type RuleStats = {
  days: number;
  triggered: number;
  sent: number;
  actions: number;
  emailed: number;
  belled: number;
  skippedPref: number;
  skippedCap: number;
  skippedChannel: number;
  opened: number;
  converted: number;
  lastRunAt: string | null;
};

export type Rule = {
  key: string;
  group: RuleGroup;
  label: string;
  description: string;
  trigger: string;
  audience: 'user' | 'team';
  priority: 'business' | 'engagement' | 'marketing';
  cadence: string;
  channels: Channel[];
  defaultChannel: Channel;
  paramFields: ParamField[];
  defaultParams: Record<string, unknown>;
  prefCategory: string | null;
  capped: boolean;
  managedBy: string | null;
  conversion: string | null;
  templateKey: string | null;
  templateVars: string[];
  hasBell: boolean;
  teamCategory: string | null;
  config: RuleConfig;
  effective: { email: boolean; bell: boolean };
  stats: RuleStats;
};

export type RuleList = { items: Rule[]; proMode: boolean; guards: Guards; openTracking: boolean };
export type Guards = { weeklyCapPerUser: number; conversionWindowDays: number };
export type WelcomeTip = { profil: string; d3: string; d7: string; link: string };

export type RuleSend = { id: string; subjectKey: string; status: string; emailed: boolean; belled: boolean; convertedAt: string | null; createdAt: string; meta: Record<string, unknown> };

export type RuleDetail = Rule & {
  proMode: boolean;
  template: { subject: string; body: string; customized: boolean } | null;
  defaultTemplate: { subject: string; body: string; vars: string[] } | null;
  defaultBell: { title: string; body: string } | null;
  /** E-mails supplémentaires (seconde tentative, dernier rappel). */
  extraTemplates?: { key: string; label: string; vars: string[]; template: { subject: string; body: string; customized: boolean } }[];
  recent: RuleSend[];
};

export type RulePreview = { email: { subject: string; html: string; text: string; priority: string; audience: string } | null; bell: { title: string; body: string } | null };

export type NewsletterDraft = { id: string; period: string; subject: string; body: string; status: 'draft' | 'approved' | 'sent' | 'discarded'; /** Envoi commencé, pas fini : plus rien ne se change (absent d'une API plus ancienne). */ sending?: boolean; approvedAt: string | null; sentAt: string | null; recipients: number; createdAt: string };

export type BackupStatus = { configured: false } | { configured: true; lastSuccessAt: string | null; ageHours: number | null; error?: string };

export const GROUPS: Record<RuleGroup, { title: string; help: string }> = {
  business: { title: 'Valeur business', help: 'E-mail autorisé même sur l’offre gratuite de Resend : ces messages rapportent (leads, devis, paiements, candidats).' },
  engagement: { title: 'Engagement', help: 'Cloche d’abord ; l’e-mail ne part qu’en mode Pro (E-mails → Plafonds), pour garder le quota gratuit.' },
  quality: { title: 'Qualité et modération', help: 'Pré-tri des annonces, vérifications, données personnelles (loi 09-08).' },
  ops: { title: 'Exploitation', help: 'Rapport de l’équipe, sauvegardes, stockage.' },
};

export const CHANNEL_LABEL: Record<Channel, string> = { email: 'E-mail', bell: 'Cloche', both: 'E-mail + cloche', none: 'Action seule' };

export const SEND_STATUS: Record<string, { label: string; color: string }> = {
  sent: { label: 'Envoyé', color: 'blue' },
  action: { label: 'Action', color: 'purple' },
  skipped_pref: { label: 'Ignoré (préférences)', color: 'default' },
  skipped_cap: { label: 'Ignoré (plafond)', color: 'gold' },
  skipped_channel: { label: 'Aucun canal', color: 'default' },
};

export const NEWSLETTER_STATUS: Record<NewsletterDraft['status'], { label: string; color: string }> = {
  draft: { label: 'À relire', color: 'gold' },
  approved: { label: 'Validée', color: 'blue' },
  sent: { label: 'Envoyée', color: 'success' },
  discarded: { label: 'Écartée', color: 'default' },
};
