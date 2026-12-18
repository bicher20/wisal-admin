/** Contrat de l'API des e-mails (/api/admin/emails) : consommation Resend, journal, suppression, aperçus. */
export const DELIVERY_STATUSES = ['queued', 'sent', 'failed', 'deferred', 'delivered', 'bounced', 'complained', 'delivery_failed', 'suppressed'] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

/** Libellés et couleurs (préréglages Ant Design) des statuts d'envoi, partagés avec le journal de l'équipe. */
export const DELIVERY_STATUS: Record<DeliveryStatus, { label: string; color: string; help: string }> = {
  queued: { label: 'En attente', color: 'processing', help: 'En file d’envoi.' },
  deferred: { label: 'Reporté', color: 'gold', help: 'Reporté (plafond Resend ou priorité faible) : part automatiquement à la date indiquée.' },
  sent: { label: 'Envoyé', color: 'blue', help: 'Accepté par Resend ; la livraison sera confirmée par le webhook.' },
  delivered: { label: 'Délivré', color: 'success', help: 'Arrivé dans la boîte du destinataire.' },
  bounced: { label: 'Rejeté', color: 'error', help: 'Refusé par le serveur du destinataire.' },
  complained: { label: 'Signalé spam', color: 'magenta', help: 'Le destinataire l’a signalé comme indésirable.' },
  delivery_failed: { label: 'Échec Resend', color: 'error', help: 'Resend n’a pas pu l’envoyer.' },
  failed: { label: 'Échec', color: 'error', help: 'Échec définitif après plusieurs tentatives.' },
  suppressed: { label: 'Non envoyé', color: 'default', help: 'Adresse en liste de suppression.' },
};

export type EmailPriority = 'critical' | 'normal' | 'low';
export const PRIORITY: Record<EmailPriority, { label: string; color: string; help: string }> = {
  critical: { label: 'Critique', color: 'red', help: 'Toujours envoyé (codes, mot de passe, commandes, reçus).' },
  normal: { label: 'Normale', color: 'blue', help: 'Reporté seulement quand le plafond est atteint.' },
  low: { label: 'Faible', color: 'default', help: 'Reporté au lendemain au-delà du seuil du jour (résumés, alertes, newsletter).' },
};

export type EmailDelivery = {
  id: string;
  template: string;
  category: string | null;
  recipients: string[];
  subject: string;
  status: DeliveryStatus;
  priority: EmailPriority;
  audience: 'user' | 'team';
  attempts: number;
  providerId: string | null;
  lastError: string | null;
  lastEvent: string | null;
  lastEventAt: string | null;
  deferredUntil: string | null;
  isTest: boolean;
  sentAt: string | null;
  createdAt: string;
  resentFromId: string | null;
  resendable: boolean;
};

export type QuotaConfig = { dailyCap: number; monthlyCap: number; lowDeferPct: number; alertPct: number };
export type UsageReport = {
  config: QuotaConfig;
  day: { period: string; count: number; cap: number; pct: number; lowDeferred: boolean };
  month: { period: string; count: number; cap: number; pct: number };
  deferred: number;
  history: { period: string; count: number }[];
};

export type Suppression = { email: string; reason: 'bounce' | 'complaint' | 'unsubscribe' | 'manual'; detail: string | null; createdAt: string };
export const SUPPRESSION_REASON: Record<Suppression['reason'], { label: string; color: string; help: string }> = {
  bounce: { label: 'Rejet définitif', color: 'error', help: 'Plus aucun e-mail.' },
  complaint: { label: 'Plainte (spam)', color: 'magenta', help: 'Seuls les e-mails critiques partent encore.' },
  manual: { label: 'Ajout manuel', color: 'default', help: 'Seuls les e-mails critiques partent encore.' },
  unsubscribe: { label: 'Désinscription', color: 'gold', help: 'Plus d’e-mails non essentiels (priorité faible).' },
};

export type Preview = { key: string; subject: string; html: string; text: string; priority: EmailPriority; audience: 'user' | 'team'; headers: Record<string, string> };
export type PreviewKey = { key: string; label: string; editable: boolean };
