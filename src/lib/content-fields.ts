/**
 * Champs des fiches de chaque rubrique à annonces, tels que l'équipe les édite dans l'admin.
 * Mêmes valeurs et mêmes bornes que les schémas de l'API (immo.schema, transfer.schema, career.schema) :
 * l'API reste la seule à valider ; ces bornes servent à guider la saisie.
 * Les listes de valeurs (types, métiers, spécialités…) seront remplacées par les sélecteurs de la taxonomie
 * (catégories et tags gérés dans l'admin) dès sa fusion.
 */
import { at, pathKey, put, same } from './fields';
import { env } from './env';

export type FieldKind = 'text' | 'textarea' | 'int' | 'bool' | 'select' | 'multi' | 'tags' | 'date';
export type FieldSpec = { name: string; label: string; kind: FieldKind; options?: Record<string, string>; required?: boolean; min?: number; max?: number; help?: string };
export type ListingRubric = 'immo' | 'transfer' | 'career';

const IMMO_TRANSACTIONS = { rent: 'Location', sale: 'Vente', lease_transfer: 'Cession de droit au bail', part_time: 'Location à temps partiel / partage de cabinet' };
const IMMO_CATEGORIES = {
  bare_premises: 'Local nu',
  medical_floor: 'Plateau médical',
  equipped_cabinet: 'Cabinet déjà équipé',
  medical_center_unit: 'Local dans un centre médical',
  professional_apartment: 'Appartement à usage professionnel',
  villa: 'Villa à usage professionnel',
};
const PRICE_UNITS = { month: 'par mois', total: 'prix total', half_day: 'par demi-journée' };

const TRANSFER_TRANSACTIONS = { full_sale: 'Cession totale', progressive_sale: 'Cession progressive', collaboration: 'Collaboration en vue de cession', association: 'Association (entrée au capital)', wanted: 'Recherche de cabinet (repreneur)' };
const PRACTICE_TYPES = { general: 'Omnipratique', orthodontics: 'Orthodontie', implantology: 'Implantologie', pediatric: 'Pédodontie', periodontics: 'Parodontologie', multi: 'Cabinet de groupe / centre' };
const REVENUE_RANGES = { lt_500k: 'Moins de 500 000 MAD', '500k_1m': '500 000 à 1 M MAD', '1m_2m': '1 à 2 M MAD', '2m_4m': '2 à 4 M MAD', gt_4m: 'Plus de 4 M MAD' };

export const CONTRACT_TYPES = { cdi: 'CDI', cdd: 'CDD', replacement: 'Remplacement', shift: 'Vacations / temps partiel', collaboration: 'Collaboration libérale', internship: 'Stage' };
const PROFESSIONS = {
  dentist: 'Chirurgien-dentiste',
  orthodontist: 'Orthodontiste',
  oral_surgeon: 'Chirurgien oral / implantologue',
  pediatric_dentist: 'Pédodontiste',
  dental_assistant: 'Assistant(e) dentaire',
  secretary: 'Secrétaire / accueil',
  prosthetist: 'Prothésiste dentaire',
  radiology_tech: 'Manipulateur(trice) radio',
  sales: 'Commercial(e) / délégué(e) dentaire',
  practice_manager: 'Responsable de cabinet ou de centre',
  other: 'Autre métier',
};
export const EXPERIENCE_LEVELS = { student: 'Étudiant(e) / stage', junior: 'Débutant(e) (0 à 2 ans)', experienced: 'Confirmé(e) (3 à 7 ans)', senior: 'Expert(e) (8 ans et plus)' };
const SPECIALTIES = { general: 'Omnipratique', orthodontics: 'Orthodontie', implantology: 'Implantologie', endodontics: 'Endodontie', periodontics: 'Parodontologie', pediatric: 'Pédodontie', prosthodontics: 'Prothèse', aesthetics: 'Esthétique', surgery: 'Chirurgie orale' };
const LANGUAGES = { fr: 'Français', ar: 'Arabe', amz: 'Amazigh', en: 'Anglais', es: 'Espagnol' };
const BENEFITS = { health_insurance: 'Mutuelle / assurance maladie', transport: 'Prime de transport', bonus: 'Primes / intéressement', training: 'Formation continue prise en charge', equipment: 'Plateau technique récent', flexible_hours: 'Horaires aménageables' };

export type RubricSpec = {
  label: string;
  transactionLabel: string;
  transactions: Record<string, string>;
  categoryLabel: string;
  categories: Record<string, string>;
  /** Champs principaux en plus de titre, description, ville, quartier. */
  core: FieldSpec[];
  details: FieldSpec[];
  /** Position (épingle) et adresse privée : Immobilier seulement. */
  location: boolean;
  photos: boolean;
  /** Types de comptes au nom desquels publier (règle de l'API). */
  ownerHint: string;
  descriptionMin: number;
  /** Longueur maximale acceptée par l'API (admin-08 : immo.schema / transfer.schema 6000, career.schema 8000). */
  descriptionMax: number;
};

export const RUBRIC_SPECS: Record<ListingRubric, RubricSpec> = {
  immo: {
    label: 'Immobilier',
    transactionLabel: 'Transaction',
    transactions: IMMO_TRANSACTIONS,
    categoryLabel: 'Type de bien',
    categories: IMMO_CATEGORIES,
    core: [
      { name: 'price', label: 'Prix (MAD)', kind: 'int', min: 0, max: 10_000_000_000 },
      { name: 'priceUnit', label: 'Unité du prix', kind: 'select', options: PRICE_UNITS, help: 'Obligatoire si un prix est indiqué ; une vente s’affiche en prix total.' },
      { name: 'surfaceM2', label: 'Surface (m²)', kind: 'int', min: 5, max: 100_000, required: true },
    ],
    details: [
      { name: 'floor', label: 'Étage', kind: 'int', min: -2, max: 60 },
      { name: 'elevator', label: 'Ascenseur', kind: 'bool' },
      { name: 'roomsPossible', label: 'Salles de soins possibles', kind: 'int', min: 1, max: 30 },
      { name: 'waterAndDrainage', label: 'Arrivées d’eau et évacuations', kind: 'bool' },
      { name: 'electricalPowerKva', label: 'Puissance électrique (kVA)', kind: 'int', min: 1, max: 500 },
      { name: 'parking', label: 'Parking', kind: 'bool' },
      { name: 'accessibility', label: 'Accessible PMR', kind: 'bool' },
      { name: 'airConditioning', label: 'Climatisation', kind: 'bool' },
      { name: 'streetVisibility', label: 'Visibilité sur rue', kind: 'bool' },
      { name: 'professionalUseAllowed', label: 'Usage professionnel autorisé', kind: 'bool' },
      { name: 'dentalSuitable', label: 'Adapté à un cabinet dentaire', kind: 'bool' },
      { name: 'availableFrom', label: 'Disponible à partir du', kind: 'date' },
      { name: 'monthlyCharges', label: 'Charges mensuelles (MAD)', kind: 'int', min: 0, max: 1_000_000 },
      { name: 'depositMonths', label: 'Dépôt de garantie (mois)', kind: 'int', min: 0, max: 24 },
      { name: 'equipmentIncluded', label: 'Équipements inclus', kind: 'tags', help: 'Saisissez puis Entrée (30 au plus).' },
      { name: 'slotsAvailable', label: 'Créneaux disponibles (temps partiel)', kind: 'tags' },
    ],
    location: true,
    photos: true,
    ownerHint: 'Praticien, agence ou propriétaire',
    descriptionMin: 50,
    descriptionMax: 6000,
  },
  transfer: {
    label: 'Cession de cabinets',
    transactionLabel: 'Type d’opération',
    transactions: TRANSFER_TRANSACTIONS,
    categoryLabel: 'Type de cabinet',
    categories: PRACTICE_TYPES,
    core: [{ name: 'price', label: 'Prix demandé (MAD)', kind: 'int', min: 0, max: 1_000_000_000 }],
    details: [
      { name: 'priceVisible', label: 'Prix visible sur l’annonce', kind: 'bool' },
      { name: 'revenueRange', label: 'Chiffre d’affaires annuel', kind: 'select', options: REVENUE_RANGES },
      { name: 'profitRange', label: 'Bénéfice annuel', kind: 'select', options: REVENUE_RANGES },
      { name: 'chairs', label: 'Fauteuils', kind: 'int', min: 1, max: 50 },
      { name: 'staffCount', label: 'Salariés', kind: 'int', min: 0, max: 200 },
      { name: 'yearsActive', label: 'Années d’activité', kind: 'int', min: 0, max: 80 },
      { name: 'premises', label: 'Locaux', kind: 'select', options: { lease: 'En location', owned: 'En propriété' } },
      { name: 'activePatientsRange', label: 'Patients actifs', kind: 'select', options: { lt_500: 'Moins de 500', '500_1500': '500 à 1 500', '1500_3000': '1 500 à 3 000', gt_3000: 'Plus de 3 000' } },
      { name: 'equipmentSummary', label: 'Équipement (résumé)', kind: 'textarea', max: 1000 },
      { name: 'reason', label: 'Motif de la cession', kind: 'select', options: { retirement: 'Retraite', relocation: 'Déménagement', career_change: 'Reconversion', health: 'Santé', other: 'Autre' } },
      { name: 'timeline', label: 'Délai souhaité', kind: 'select', options: { immediate: 'Immédiat', lt_6_months: 'Moins de 6 mois', '6_12_months': '6 à 12 mois', gt_12_months: 'Plus de 12 mois' } },
      { name: 'accompanimentMonths', label: 'Accompagnement par le cédant (mois)', kind: 'int', min: 0, max: 36 },
      { name: 'budgetMax', label: 'Budget maximum du repreneur (MAD)', kind: 'int', min: 0, max: 1_000_000_000, help: 'Annonce de recherche uniquement.' },
    ],
    location: false,
    photos: true,
    ownerHint: 'Praticien (cession) ou repreneur (recherche)',
    descriptionMin: 50,
    descriptionMax: 6000,
  },
  career: {
    label: 'Emploi',
    transactionLabel: 'Contrat',
    transactions: CONTRACT_TYPES,
    categoryLabel: 'Métier',
    categories: PROFESSIONS,
    core: [{ name: 'price', label: 'Salaire minimum (ou montant unique)', kind: 'int', min: 0, max: 10_000_000 }],
    details: [
      { name: 'experienceLevel', label: 'Niveau', kind: 'select', options: EXPERIENCE_LEVELS, required: true, help: 'Stage = Étudiant(e) ; premier emploi = Débutant(e) : affichés aussi dans Campus.' },
      { name: 'schedule', label: 'Temps de travail', kind: 'select', options: { full_time: 'Temps plein', part_time: 'Temps partiel' }, required: true },
      { name: 'salaryPeriod', label: 'Période du salaire', kind: 'select', options: { month: 'par mois', day: 'par jour', percent: '% des honoraires (rétrocession)' } },
      { name: 'salaryMax', label: 'Salaire maximum', kind: 'int', min: 0, max: 10_000_000 },
      { name: 'salaryVisible', label: 'Salaire visible', kind: 'bool' },
      { name: 'startDate', label: 'Début', kind: 'date' },
      { name: 'endDate', label: 'Fin (CDD, stage, remplacement)', kind: 'date' },
      { name: 'daysPerWeek', label: 'Jours par semaine', kind: 'int', min: 1, max: 7 },
      { name: 'positions', label: 'Postes à pourvoir', kind: 'int', min: 1, max: 50 },
      { name: 'urgent', label: 'Urgent', kind: 'bool' },
      { name: 'specialties', label: 'Spécialités', kind: 'multi', options: SPECIALTIES },
      { name: 'languages', label: 'Langues', kind: 'multi', options: LANGUAGES },
      { name: 'benefits', label: 'Avantages', kind: 'multi', options: BENEFITS },
    ],
    location: false,
    photos: false,
    ownerHint: 'Structure qui recrute : cabinet, laboratoire, fournisseur ou organisme de formation',
    descriptionMin: 80,
    descriptionMax: 8000,
  },
};

/** Adresse publique d'une fiche sur le site. */
export function publicUrl(rubric: string, slug: string): string {
  const path = rubric === 'career' ? `/career/${slug}` : rubric === 'academy' ? `/academy/${slug}` : `/${rubric}/annonce/${slug}`;
  return `${env.NEXT_PUBLIC_SITE_URL}${path}`;
}

const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

/**
 * Valeurs du formulaire → corps attendu par l'API : champs vides retirés (l'API refuse une chaîne vide),
 * détails regroupés, position envoyée seulement avec ses deux coordonnées.
 */
export function toApiData(spec: RubricSpec, v: Record<string, unknown>, opts: { keepEmptyArrays?: boolean } = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of ['transaction', 'category', 'title', 'description', 'city', 'district', ...spec.core.map((f) => f.name)]) if (!empty(v[k])) out[k] = v[k];
  const details: Record<string, unknown> = {};
  const src = (v.details ?? {}) as Record<string, unknown>;
  for (const f of spec.details) {
    const x = src[f.name];
    if (Array.isArray(x) && x.length === 0 && opts.keepEmptyArrays) details[f.name] = [];
    else if (!empty(x)) details[f.name] = x;
  }
  out.details = details;
  // Tags communs (Emploi) : liste envoyée telle quelle, vide comprise (pour retirer tous les tags choisis)
  if (Array.isArray(v.tags)) out.tags = v.tags;
  if (spec.location) {
    if (!empty(v.addressPrivate)) out.addressPrivate = v.addressPrivate;
    if (!empty(v.lat) && !empty(v.lng)) {
      out.lat = v.lat;
      out.lng = v.lng;
      out.locationConfirmed = v.locationConfirmed === true;
      // Seul identifiant Google conservable (conditions Google) ; jamais les coordonnées proposées par Google
      if (!empty(v.placeId)) out.placeId = v.placeId;
    }
  }
  return out;
}

/** Champs contrôlés l'un par rapport à l'autre : quand l'un change, les autres l'accompagnent pour que l'API puisse vérifier. */
const TOGETHER = [
  ['transaction', 'price', 'priceUnit'],
  ['price', 'details.salaryMax', 'details.salaryPeriod'],
  ['details.startDate', 'details.endDate'],
];

/**
 * Modification d'une annonce : seuls les champs changés, avec ceux qui se contrôlent ensemble. Un champ vidé part à `null`
 * (« efface cette valeur »), une liste vidée à `[]`. La position part entière, et seulement si l'épingle a bougé.
 */
export function listingChanges(spec: RubricSpec, before: object, after: object): Record<string, unknown> {
  const names = ['transaction', 'category', 'title', 'description', 'city', 'district', ...spec.core.map((f) => f.name), ...(spec.location ? ['addressPrivate'] : []), 'tags'];
  const paths = [...names.map((n) => [n]), ...spec.details.map((f) => ['details', f.name])];
  const changed = new Set(paths.filter((p) => !same(at(before, p), at(after, p))).map(pathKey));
  const related = new Set(TOGETHER.filter((g) => g.some((k) => changed.has(k))).flat());
  const out: Record<string, unknown> = {};
  for (const p of paths) {
    const v = at(after, p);
    if (changed.has(pathKey(p))) put(out, p, Array.isArray(v) ? v : empty(v) ? null : v);
    else if (related.has(pathKey(p)) && !empty(v)) put(out, p, v);
  }
  const pin = (o: object) => ['lat', 'lng', 'placeId'].map((k) => at(o, [k]) ?? null);
  if (spec.location && !same(pin(before), pin(after))) {
    const [lat, lng, placeId] = pin(after);
    Object.assign(out, lat === null && lng === null ? { lat: null, lng: null } : { lat, lng, locationConfirmed: at(after, ['locationConfirmed']) === true, ...(placeId ? { placeId } : {}) });
  }
  return out;
}

/** Prix d'une annonce Immobilier : même règle qu'à la création, que l'API ne contrôle pas à la modification. */
export function immoPriceProblem(v: { transaction?: unknown; price?: unknown; priceUnit?: unknown }): string | null {
  if (!empty(v.price) && empty(v.priceUnit)) return 'Précisez l’unité du prix.';
  if (v.transaction === 'sale' && !empty(v.priceUnit) && v.priceUnit !== 'total') return 'Une vente s’affiche en prix total.';
  return null;
}

/** Ce qui empêche d'enregistrer la fiche complète, une fois la saisie posée sur la version relue ; null : rien. */
export function listingProblem(spec: RubricSpec, after: object): string | null {
  if (spec !== RUBRIC_SPECS.immo) return null;
  if (empty(at(after, ['lat'])) !== empty(at(after, ['lng']))) return 'Latitude et longitude vont ensemble : complétez la position, ou videz les deux pour la retirer.';
  return immoPriceProblem(after);
}

/** Champs vidés (`null` dans `sent`) que l'API a refusés : leurs noms, pour le dire au lieu d'un message technique. */
export function refusedClears(spec: RubricSpec, issues: { path?: unknown[] }[], sent: Record<string, unknown>): string[] {
  const labels: Record<string, string> = { district: 'Quartier', addressPrivate: 'Adresse' };
  for (const f of [...spec.core, ...spec.details]) labels[f.name] = f.label;
  const paths = issues.map((i) => (i.path ?? []).map(String));
  return [...new Set(paths.filter((p) => p.length && at(sent, p) === null).map((p) => labels[p.at(-1)!] ?? p.at(-1)!))];
}
