/** Libellés d'interface (français) des valeurs techniques de l'API. Rubriques : mêmes libellés que le menu du site (18/12/2026). */
export const RUBRICS: Record<string, string> = {
  immo: 'Immobilier',
  transfer: 'Cession de cabinets',
  finance: 'Financement',
  equip: 'Équipement',
  career: 'Emploi',
  academy: 'Formation',
  design: 'Aménagement',
  build: 'Travaux',
  supply: 'Fournitures',
  campus: 'Campus',
  lab: 'Laboratoires',
  media: 'Actualités',
};

/** Rubriques d'un lead (CRM, délais, tableau de bord) : rubriques publiques + « Compte » (demandes de crédits…). */
export const LEAD_RUBRICS: Record<string, string> = { ...RUBRICS, account: 'Compte' };

export const LEAD_TYPES: Record<string, string> = {
  contact_annonce: 'Contact sur une annonce',
  demande_financement: 'Demande de financement',
  financement_reprise: 'Financement d’une reprise',
  demande_credits: 'Demande de crédits',
  demande_dossier: 'Accès à un dossier de cession',
  devis: 'Demande de devis',
  demande_devis: 'Demande de devis',
  demande_demo: 'Demande de démonstration',
  demande_rappel: 'Demande de rappel',
  cession_cabinet: 'Cession de cabinet',
  commande_supply: 'Commande de fournitures',
  inscription_formation: 'Inscription à une formation',
  brief_conception: 'Projet d’aménagement',
  devis_travaux: 'Devis de travaux',
  recrutement_accompagne: 'Recrutement accompagné',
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
  recontact_due: 'Relance programmée : demande rouverte',
};

/** Projet de cabinet du client : types, étapes dans l'ordre et états (contrat du 27/12/2026). */
export const CABINET_KINDS: Record<string, string> = { creation: 'Création de cabinet', takeover: 'Reprise de cabinet', extension: 'Agrandissement ou rénovation', equipment: 'Renouvellement du matériel' };
export const CABINET_STEPS: Record<string, string> = { preparation: 'Préparation', local: 'Local', finance: 'Financement', design: 'Aménagement', formalities: 'Démarches et autorisations', build: 'Travaux', equip: 'Équipement', team: 'Équipe', opening: 'Ouverture' };
/** Mêmes mots que l'espace du client, avec la même précision. */
export const CABINET_STATES: Record<string, string> = { todo: 'À faire', active: 'En cours', waiting: 'En cours · réponse attendue', answered: 'En cours · réponse reçue, au client de répondre', blocked: 'Bloqué', done: 'Terminé', skipped: 'Pas concerné' };
export const CABINET_UNDERWAY = 'En cours · proposition retenue ou commande en route';
export const CABINET_BLOCKS: Record<string, string> = { answer: 'Attend une réponse', document: 'Il manque un document', budget: 'Budget insuffisant', decision: 'Hésite encore', other: 'Autre raison' };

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
  design_firm: 'Cabinet de conception',
  contractor: 'Entreprise de travaux',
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
  notifications_manager: 'Notifications et e-mails',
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

/**
 * Titre et description SEO par défaut des accueils de rubrique (valeurs du code du site, wisal-front src/app/<rubrique>/page.tsx),
 * affichés quand l'équipe n'a rien saisi : ce que Google voit tant que le champ reste vide.
 */
export const RUBRIC_SEO_DEFAULTS: Record<string, { title: string; description: string }> = {
  immo: { title: 'Locaux pour cabinet dentaire à louer ou à vendre', description: 'Plateaux médicaux, locaux nus et cabinets équipés pour dentistes partout au Maroc. Annonces vérifiées et contact accompagné par l’équipe Wisal.' },
  transfer: { title: 'Cabinets dentaires à reprendre au Maroc', description: 'Cessions, associations et collaborations de cabinets dentaires au Maroc. Annonces anonymes : dossier complet après engagement de confidentialité.' },
  finance: { title: 'Financement pour dentistes : crédit et leasing', description: 'Simulez un crédit ou un leasing (local, reprise de cabinet, équipement dentaire), calculez votre capacité d’emprunt et faites étudier votre dossier sans frais.' },
  equip: { title: 'Matériel dentaire : fauteuils, autoclaves, radiologie, scanners', description: 'Catalogue d’équipement dentaire neuf, de démonstration et reconditionné, avec devis, installation, formation et financement partout au Maroc.' },
  career: { title: 'Emplois et remplacements dentaires au Maroc', description: 'Offres d’emploi pour dentistes, assistant(e)s, secrétaires et prothésistes : CDI, CDD, remplacements et stages en cabinet au Maroc. Candidature gratuite.' },
  academy: { title: 'Formations continues pour dentistes et assistant(e)s au Maroc', description: 'Formations dentaires en implantologie, endodontie, orthodontie, prothèse et gestion du cabinet, en présentiel au Maroc ou en ligne.' },
  design: { title: 'Aménagement de cabinet dentaire : architectes au Maroc', description: 'Architectes et designers vérifiés pour concevoir votre cabinet dentaire : annuaire par ville et prestation, brief gratuit, propositions relayées par Wisal.' },
  build: { title: 'Travaux de cabinet dentaire : entreprises vérifiées au Maroc', description: 'Plomberie dentaire, électricité, radioprotection, climatisation : demandez des devis à des entreprises vérifiées pour les travaux de votre cabinet dentaire.' },
  supply: { title: 'Consommables dentaires : commande en ligne et livraison au Maroc', description: 'Consommables et petit matériel dentaire : prix dégressifs par quantité, livraison partout au Maroc, paiement à la livraison ou par carte.' },
  campus: { title: 'Campus : stages et premiers emplois dentaires', description: 'Étudiants et jeunes diplômés en médecine dentaire, assistanat et prothèse : stages, premiers emplois, guides d’installation et événements au Maroc.' },
  lab: { title: 'Laboratoires de prothèse dentaire au Maroc', description: 'Laboratoires de prothèse dentaire vérifiés (fixe, amovible, orthodontie, CFAO). Envoyez vos bons de travail et suivez chaque étape en ligne.' },
  media: { title: 'Actualités et guides du dentaire au Maroc', description: 'Actualités, guides pratiques et conseils pour s’installer, gérer son cabinet, s’équiper et se former : la rédaction Wisal au service des dentistes au Maroc.' },
};

/** Motif d'un mouvement de crédits. */
export const CREDIT_REASONS: Record<string, string> = { welcome: 'Bienvenue', referral_sponsor: 'Parrainage (parrain)', referral_referee: 'Parrainage (filleul)', purchase: 'Pack', admin_adjustment: 'Ajustement équipe', spend: 'CV consulté', refund: 'Pack remboursé' };
