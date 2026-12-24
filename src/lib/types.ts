/** Formes des réponses de l'API utilisées par l'administration. */
export type Person = { id: string | null; firstName: string | null; lastName: string | null; email: string | null; phone: string | null };

export type Lead = {
  id: string;
  reference: string;
  rubric: string;
  type: string;
  city: string | null;
  subjectType: string | null;
  subjectId: string | null;
  stage: string;
  stageLabel: string;
  stageKind: 'open' | 'won' | 'lost';
  assigneeId: string | null;
  slaDueAt: string;
  firstContactAt: string | null;
  closedAt: string | null;
  invoicedAt: string | null;
  /** Relance programmée d'un lead perdu (motif « Relancer après N jours ») ; absente des API antérieures au 22/12/2026. */
  recontactAt?: string | null;
  createdAt: string;
  requester: Person | null;
  guest: { name: string | null; email: string | null; phone: string | null } | null;
  /**
   * Délai de première réponse (API du 22/12/2026, absents avant) : premier appel / e-mail / WhatsApp de l'équipe, minutes
   * ouvrées depuis la création, et respect de l'objectif ; null sans réponse.
   */
  firstResponseAt?: string | null;
  firstResponseMinutes?: number | null;
  firstResponseOnTime?: boolean | null;
  /** Étiquettes internes du CRM. */
  labels?: { id: string; name: string; color: 'blue' | 'green' | 'orange' | 'red' | 'purple' | 'gray' }[];
};

export type LeadEvent = { id: string; leadId: string; type: string; actorId: string | null; body: string | null; meta: Record<string, unknown> | null; createdAt: string };
export type LeadDetail = Lead & { message: string | null; data: Record<string, unknown>; source: Record<string, string>; /** Accord général d'avant le 24/12/2026 : historique dès que `consents` existe. */ partnerConsentAt: string | null; lostReasonId: string | null; events: LeadEvent[] } & {
  /** Accords par partenaire, le plus récent d'abord ; absents des API antérieures. */
  consents?: { partnerId: string; partnerName: string; grantedAt: string; withdrawnAt: string | null }[];
  /** Accords demandés par l'équipe, pas encore donnés. */
  consentRequests?: { partnerId: string; partnerName: string }[];
};
/** Partenaire proposé aux clients. `accepted` : déjà accepté au moins une fois, nom et structure figés. */
export type Partner = { id: string; name: string; organizationId: string | null; organizationName: string | null; /** Nom que le client lit avant d'accepter ; absent des API antérieures. */ shownName?: string; rubrics: string[]; active: boolean; activeConsents: number; accepted: boolean };

export type Stage = { id: string; key: string; label: string; position: number; kind: 'open' | 'won' | 'lost'; countsAsContact: boolean; active: boolean; isSystem?: boolean };
export type LostReason = { id: string; key: string; label: string; excludeFromConversion: boolean; recontactAfterDays: number | null; active: boolean };
export type RoutingRule = { id: string; rubric: string; city: string | null; assigneeIds: string[]; priority: number; active: boolean };

export type Staff = { id: string; email: string; firstName: string; lastName: string; status: string; mfaEnabled: boolean; lastLoginAt: string | null; relations: string[]; roles: { id: string; name: string }[] };
export type Role = { id: string; key: string; name: string; description: string | null; relations: string[]; members: number };

export type Overview = {
  leads: { today: number; last7Days: number; open: number; unassigned: number; overdue: number };
  toReview: { listings: number; resales: number; organizations: number; practitioners: number; accessRequests: number; reports: number };
  users: { total: number; new7Days: number };
  listingsLive: number;
};

export type LeadStats = {
  total: number;
  overdue: number;
  avgFirstContactMinutes: number | null;
  slaRate: number | null;
  conversionRate: number | null;
  byRubric: { rubric: string; n: number }[];
  bySource: { source: string; n: number }[];
  byAssignee: { assigneeId: string | null; n: number; won: number }[];
  /** Délai de première réponse en heures ouvrées (API du 22/12/2026, absent avant). */
  firstResponse?: FirstResponseStats;
};

/** Indicateurs du délai de première réponse d'un groupe de demandes ; valeurs null sous l'échantillon minimal. */
export type FirstResponseGroup = {
  leads: number;
  responded: number;
  pending: number;
  missed: number;
  closedWithoutResponse: number;
  withinTarget: number;
  rateBase: number;
  sufficient: boolean;
  medianMinutes: number | null;
  p90Minutes: number | null;
  withinTargetRate: number | null;
};

export type FirstResponseStats = FirstResponseGroup & {
  targetMinutes: number;
  minSample: number;
  hours: { days: Record<string, [number, number]>; timeZone: string };
  byRubric: (FirstResponseGroup & { rubric: string })[];
  bySource: (FirstResponseGroup & { source: string })[];
};

/** Annonce telle que renvoyée par la file de modération (ligne brute de la table). */
/** Pré-tri automatique (automatisation « Pré-tri des annonces ») : plus le score est haut, plus l'annonce est à vérifier. */
export type Prescreen = { score: number; flags: { code: 'duplicate' | 'contact_in_text' | 'banned_word' | string; detail: string }[]; checkedAt: string };

export type ModListing = {
  prescreen?: Prescreen | null;
  id: string;
  slug: string;
  rubric: string;
  ownerId: string;
  organizationId: string | null;
  status: string;
  transaction: string;
  category: string;
  title: string;
  description: string;
  city: string;
  district: string | null;
  price: number | null;
  priceUnit: string | null;
  details: Record<string, unknown>;
  contactMode: 'wisal' | 'direct';
  rejectionReason: string | null;
  featuredUntil: string | null;
  viewsCount: number;
  contactsCount: number;
  publishedAt: string | null;
  expiresAt: string | null;
  updatedAt: string;
  createdAt: string;
};

export type Conversation = { id: string; userId: string; subject: string; status: 'open' | 'closed'; assigneeId: string | null; leadId: string | null; userUnread: number; staffUnread: number; lastMessageAt: string; createdAt: string };
export type Message = { id: string; conversationId: string; authorId: string; fromStaff: boolean; body: string; createdAt: string };
