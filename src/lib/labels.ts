/** Libellés d'interface (français) des valeurs techniques de l'API. */
export const RUBRICS: Record<string, string> = {
  immo: 'Immo',
  transfer: 'Transfer',
  finance: 'Finance',
  equip: 'Equip',
  career: 'Career',
  academy: 'Academy',
  design: 'Design',
  build: 'Build',
  supply: 'Supply',
  campus: 'Campus',
  lab: 'Lab',
  media: 'Media',
};

export const LEAD_TYPES: Record<string, string> = {
  contact_annonce: 'Contact sur une annonce',
  demande_financement: 'Demande de financement',
  financement_reprise: 'Financement d’une reprise',
  demande_credits: 'Demande de crédits',
  demande_dossier: 'Accès à un dossier de cession',
  devis: 'Demande de devis',
};

export const ACTIVITY_TYPES: Record<string, string> = {
  note: 'Note',
  call: 'Appel',
  email: 'Email',
  whatsapp: 'WhatsApp',
  transferred_to_partner: 'Transmis au partenaire',
};

export const EVENT_TYPES: Record<string, string> = {
  created: 'Demande créée',
  assigned: 'Attribuée',
  stage_changed: 'Étape modifiée',
  note: 'Note',
  call: 'Appel',
  email: 'Email',
  whatsapp: 'WhatsApp',
  transferred_to_partner: 'Transmise au partenaire',
  sla_escalated: 'Délai de rappel dépassé',
  invoiced: 'Facturée',
};

export const LISTING_STATUS: Record<string, { label: string; color: string }> = {
  draft: { label: 'Brouillon', color: 'default' },
  pending_review: { label: 'En modération', color: 'processing' },
  published: { label: 'Publiée', color: 'success' },
  rejected: { label: 'Refusée', color: 'error' },
  expired: { label: 'Expirée', color: 'warning' },
  archived: { label: 'Archivée', color: 'default' },
};

export const ACCOUNT_TYPES: Record<string, string> = {
  practitioner: 'Chirurgien-dentiste',
  student: 'Étudiant',
  owner: 'Propriétaire',
  agency: 'Agence immobilière',
  supplier: 'Fournisseur',
  lab: 'Laboratoire',
  training_org: 'Organisme de formation',
  candidate: 'Candidat',
  buyer: 'Repreneur',
  advertiser: 'Annonceur',
};

export const USER_STATUS: Record<string, { label: string; color: string }> = {
  pending_email: { label: 'Email à confirmer', color: 'warning' },
  active: { label: 'Actif', color: 'success' },
  disabled: { label: 'Désactivé', color: 'default' },
};

export const PLATFORM_RELATIONS: Record<string, string> = {
  super_admin: 'Super admin (tous les droits)',
  moderator: 'Modération',
  sales: 'Commercial (CRM)',
  editor: 'Contenus (CMS, publicités)',
  staff: 'Équipe (accès de base)',
};

export const CREDIT_CHANNELS: Record<string, string> = {
  phone: 'Téléphone',
  email: 'Email',
  chat: 'Chat',
  bank_transfer: 'Virement reçu',
  commercial_gesture: 'Geste commercial',
};

export const ORG_TYPES: Record<string, string> = {
  cabinet: 'Cabinet',
  agency: 'Agence',
  supplier: 'Fournisseur',
  lab: 'Laboratoire',
  training_org: 'Organisme de formation',
  advertiser: 'Annonceur',
};

export const CMS_TYPES: Record<string, string> = {
  page: 'Page',
  article: 'Article',
  guide: 'Guide',
  faq: 'FAQ',
  city: 'Page ville',
  legal: 'Page légale',
};

export const REPORT_REASONS: Record<string, string> = {
  fraud: 'Arnaque ou annonce suspecte',
  wrong_info: 'Informations erronées',
  already_rented: 'Déjà loué ou vendu',
  inappropriate: 'Contenu inapproprié',
  duplicate: 'Doublon',
  other: 'Autre',
};

export const ACCESS_REQUEST_STATUS: Record<string, { label: string; color: string }> = {
  requested: { label: 'Demandé', color: 'processing' },
  prequalified: { label: 'Pré-qualifié', color: 'blue' },
  approved: { label: 'Approuvé par le cédant', color: 'success' },
  declined: { label: 'Refusé', color: 'default' },
};

export const PRODUCT_STATUS: Record<string, { label: string; color: string }> = {
  draft: { label: 'Brouillon', color: 'default' },
  pending_review: { label: 'À vérifier', color: 'processing' },
  published: { label: 'Publié', color: 'success' },
  rejected: { label: 'Refusé', color: 'error' },
  archived: { label: 'Archivé', color: 'default' },
};

export const CONDITIONS: Record<string, string> = { new: 'Neuf', demo: 'Démonstration', refurbished: 'Reconditionné', used: 'Occasion' };
export const PRICE_MODES: Record<string, string> = { shown: 'Prix affiché', from: 'À partir de', quote: 'Sur devis' };
export const SERVICES: Record<string, string> = { installation: 'Installation', training: 'Formation', maintenance: 'Maintenance', extended_warranty: 'Extension de garantie', financing: 'Financement' };

export const valueEnum = (m: Record<string, string | { label: string; color?: string }>) =>
  Object.fromEntries(Object.entries(m).map(([k, v]) => [k, typeof v === 'string' ? { text: v } : { text: v.label, status: undefined }]));
