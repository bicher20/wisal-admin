'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { PROJECT_STATUS } from '@/components/crm/project';
import { fmtDate, fmtDateTime, fmtMad } from './format';
import { RUBRIC_SPECS, type ListingRubric } from './content-fields';

/**
 * admin-05 : aucune donnée technique brute à l'écran (clés, codes, true/false, centimes). Les libellés viennent d'abord
 * du dictionnaire du site (listes modifiables par l'équipe, ex. « option.type_demande »), sinon des tables ci-dessous.
 */
type DictItem = { value: string; label: string };
type Dictionary = { texts: Record<string, string>; lists: Record<string, DictItem[]> };

export function useSiteDictionary() {
  return useQuery({ queryKey: ['site-dictionary'], staleTime: 10 * 60_000, retry: 1, queryFn: () => api<Dictionary>('/api/content/dictionary') });
}

/** Libellés des données d'une demande (CRM) et des détails d'annonce hors fiche de rubrique. */
const DATA_KEYS: Record<string, string> = {
  listingTitle: 'Annonce',
  listingId: 'Annonce liée',
  amount: 'Montant',
  montant: 'Montant',
  durationMonths: 'Durée',
  personalContribution: 'Apport personnel',
  projectType: 'Projet',
  situation: 'Situation',
  object: 'Objet du financement',
  objet: 'Objet',
  purpose: 'Objet',
  financingType: 'Type de financement',
  balance: 'Solde de crédits',
  pack: 'Pack de crédits',
  orderCode: 'Commande',
  totalCents: 'Montant total',
  paymentMethod: 'Paiement',
  paidOnline: 'Payée en ligne',
  products: 'Produits',
  preferredSlots: 'Créneaux souhaités',
  wantsFinancing: 'Financement souhaité',
  details: 'Détails du projet',
  wishedProfileIds: 'Professionnels choisis',
  timeline: 'Calendrier',
  premises: 'Local',
  services: 'Prestations',
  trades: 'Corps de métier',
  chairs: 'Fauteuils',
  surfaceM2: 'Surface (m²)',
  budgetMad: 'Budget',
  hasPlans: 'Plans disponibles',
  needsRadiology: 'Salle de radiologie',
  revenueRange: 'Chiffre d’affaires',
  price: 'Prix',
  askingPrice: 'Prix demandé',
  transaction: 'Opération',
  courseSlug: 'Formation (adresse)',
  courseTitle: 'Formation',
  sessionStartsAt: 'Début de la session',
  registrationStatus: 'Inscription',
  organizationId: 'Structure',
  organizationName: 'Structure',
  onBehalfOf: 'Cède au nom de',
  ownerId: 'Annonceur',
};

/** Valeurs codées → libellés (repli quand le dictionnaire n'a pas la liste). */
const VALUE_LISTS: Record<string, { dict?: string; values: Record<string, string> }> = {
  situation: { dict: 'option.situation_financement', values: { installed: 'Déjà installé', installing: 'En cours d’installation', student: 'Étudiant / jeune diplômé' } },
  financingType: { dict: 'option.type_financement', values: { credit: 'Crédit bancaire', leasing: 'Leasing (crédit-bail)', unknown: 'Je ne sais pas encore' } },
  object: { values: { premises: 'Achat du local', transfer: 'Reprise de cabinet', equipment: 'Équipement', works: 'Travaux d’aménagement', cash: 'Trésorerie d’installation' } },
  onBehalfOf: { values: { self: 'La personne', organization: 'Sa structure' } },
  paymentMethod: { values: { cod: 'À la livraison', cmi: 'Carte bancaire (CMI)' } },
  timeline: { dict: 'option.delai_projet', values: { asap: 'Dès que possible', within_3_months: 'Dans les 3 mois', within_6_months: 'Dans les 6 mois', later: 'Plus tard', immediate: 'Immédiate', lt_6_months: 'Moins de 6 mois', '6_12_months': '6 à 12 mois', gt_12_months: 'Plus de 12 mois' } },
  premises: { dict: 'option.local_projet', values: { found_on_wisal: 'Local trouvé sur Wisal', found_elsewhere: 'Local trouvé ailleurs', searching: 'Je cherche encore un local', existing_cabinet: 'Cabinet existant à réaménager', lease: 'En location', owned: 'En propriété' } },
  revenueRange: { dict: 'option.tranche_ca', values: {} },
  registrationStatus: { values: { pending: 'En attente', confirmed: 'Confirmée', cancelled: 'Annulée', waitlisted: 'Liste d’attente' } },
  services: {
    values: {
      space_planning: 'Plan d’aménagement et circulation', interior_design: 'Architecture intérieure', sterilization_room: 'Salle de stérilisation', radiology_room: 'Salle de radiologie',
      furniture: 'Mobilier sur mesure', lighting: 'Éclairage', signage: 'Signalétique', permits: 'Dossiers administratifs', project_management: 'Suivi de chantier', '3d_rendering': 'Rendus 3D',
    },
  },
  trades: {
    values: {
      dental_plumbing: 'Plomberie dentaire', electricity: 'Électricité', radiation_protection: 'Radioprotection', hvac: 'Climatisation et ventilation', joinery: 'Menuiserie et agencement',
      flooring: 'Sols et revêtements', painting: 'Peinture et finitions', partitions: 'Cloisons et faux plafonds', compressed_air: 'Air comprimé', turnkey: 'Clé en main',
    },
  },
};

const MAD_KEYS = /^(amount|montant|personalContribution|budgetMad|price|askingPrice|budgetMax|monthlyCharges)$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** « someKey » → « Some key » : dernier repli pour une clé que personne n'a encore nommée. */
function humanizeKey(k: string): string {
  const s = k.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_.]+/g, ' ').toLowerCase().trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Durée d'un prêt en années, les mois en complément, comme sur le site : « 7 ans (84 mois) ». */
export function loanDuration(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return years ? `${years} an${years > 1 ? 's' : ''}${rest ? ` ${rest} mois` : ''} (${months} mois)` : `${months} mois`;
}

export function makeDisplay(dict?: Dictionary) {
  const fromDict = (list: string | undefined, v: string) => (list ? dict?.lists[list]?.find((i) => i.value === v)?.label : undefined);
  const dataLabel = (k: string) => fromDict('option.donnees_demande', k) ?? DATA_KEYS[k] ?? humanizeKey(k);
  const value = (k: string, v: unknown): string => {
    if (v === null || v === undefined || v === '') return '—';
    if (typeof v === 'boolean') return v ? 'Oui' : 'Non';
    if (k === 'durationMonths' && typeof v === 'number') return loanDuration(v);
    if (typeof v === 'number') return k.endsWith('Cents') ? fmtMad(v / 100) : MAD_KEYS.test(k) ? fmtMad(v) : new Intl.NumberFormat('fr-FR').format(v);
    if (typeof v === 'string') {
      const list = VALUE_LISTS[k];
      if (list) return fromDict(list.dict, v) ?? list.values[v] ?? v;
      if (ISO_DATE.test(v)) return v.length > 10 ? fmtDateTime(v) : fmtDate(v);
      if (UUID.test(v)) return 'Fiche liée';
      return v;
    }
    if (Array.isArray(v)) {
      if (!v.length) return '—';
      return v
        .map((x) => (x && typeof x === 'object' ? String((x as { name?: unknown; title?: unknown }).name ?? (x as { title?: unknown }).title ?? '') + ((x as { quantity?: number }).quantity ? ` × ${(x as { quantity?: number }).quantity}` : '') : value(k, x)))
        .filter(Boolean)
        .join(' · ');
    }
    if (typeof v === 'object') return Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== null && x !== undefined && x !== '' && !(Array.isArray(x) && !x.length)).map(([kk, x]) => `${dataLabel(kk)} : ${value(kk, x)}`).join(' ; ') || '—';
    return String(v);
  };
  /** Statut d'une demande d'aménagement ou de travaux, avec les mots que lit le client. */
  const projectStatus = (s: string) => fromDict('statut.projet', s) ?? PROJECT_STATUS[s]?.label ?? s;
  const leadType = (t: string, fallback: Record<string, string>) => fromDict('option.type_demande', t) ?? fallback[t] ?? humanizeKey(t);
  /** Détails d'une annonce selon la fiche de sa rubrique (immo, cession, emploi), sinon libellés génériques. */
  const listingDetails = (rubric: string, details: Record<string, unknown> | null | undefined) => {
    const spec = RUBRIC_SPECS[rubric as ListingRubric];
    return Object.entries(details ?? {}).map(([k, v]) => {
      const f = spec?.details.find((d) => d.name === k);
      let shown: string;
      if (f?.options && typeof v === 'string') shown = f.options[v] ?? v;
      else if (f?.options && Array.isArray(v)) shown = v.map((x) => f.options![String(x)] ?? String(x)).join(' · ') || '—';
      else if (f?.kind === 'date' && typeof v === 'string') shown = fmtDate(v);
      else shown = value(k, v);
      return { key: k, label: f?.label ?? dataLabel(k), value: shown };
    });
  };
  const transactionCategory = (rubric: string, transaction: string | null | undefined, category: string | null | undefined) => {
    const spec = RUBRIC_SPECS[rubric as ListingRubric];
    const t = transaction ? (spec?.transactions[transaction] ?? transaction) : '';
    const c = category ? (spec?.categories[category] ?? category) : '';
    return [t, c].filter(Boolean).join(' · ') || '—';
  };
  return { dataLabel, projectStatus, value, leadType, listingDetails, transactionCategory };
}

export function useDisplay() {
  const d = useSiteDictionary();
  return makeDisplay(d.data);
}
