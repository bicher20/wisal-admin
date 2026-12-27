// @vitest-environment jsdom
import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { afficher, installerNavigateur } from './aide/ecran';
import { choisir, cliquer, enregistrer, envois, etat, page, pret, refusNomme, REGLAGES, saisir, type Doc } from './aide/collegue';

/**
 * Suite d'E15 : un test pour chaque formulaire de réglage et chaque fenêtre qui n'en avait pas. Dans l'ordre : un collègue change
 * un autre champ, il reste ; puis il change le même champ, refus qui le nomme.
 */
vi.mock('next/navigation', async () => (await import('./aide/collegue')).fausseNavigation);
vi.mock('@/lib/api', async (orig) => (await import('./aide/collegue')).fausseApi(await orig()));
beforeAll(installerNavigateur);
beforeEach(() => {
  etat.appels.length = 0;
  etat.adresse = '';
  etat.refus = null;
});
afterEach(cleanup);

const bi = (fr: string) => ({ fr, ar: 'نص' });
const jours = (de: number, a: number) => Object.fromEntries(['1', '2'].map((d) => [d, [de, a]]));
const reglages = (): Doc => ({
  'company.identity': { name: 'ALL MEDICAL', legalForm: bi('SARL'), capitalMad: 1, rcNumber: '1', rcCity: bi('Meknès'), rcCourt: bi('Tribunal'), address: bi('Rue 13'), publicationDirector: bi('M. C'), ice: '', taxId: '' },
  'contact.public': { phone: '+212 6 61 94 31 27', email: 'a@a.ma', privacyEmail: 'b@a.ma', hours: bi('9 h') },
  'whatsapp.widget': { enabled: true, paymentButton: true, number: '+212 6 61 94 31 27', messages: { page: 'p', listing: 'l', order: 'o', payment: 'p' }, include: ['/'], exclude: [] },
  'leads.slaMinutes': { immo: 120, transfer: 240 },
  'leads.businessHours': { days: jours(9, 18), holidays: ['2027-01-01'], timeZone: 'Africa/Casablanca' },
  'leads.responseHours': { days: jours(9, 18), holidays: [], timeZone: 'Africa/Casablanca', targetMinutes: 120 },
  'leads.duplicateWindowHours': 24,
  'credits.welcome': 5, 'credits.referral.sponsor': 3, 'credits.referral.referee': 2, 'credits.costs': { cvUnlock: 1 },
  'credits.packs': [{ key: 'p10', label: 'Pack 10', credits: 10, priceMad: 100 }],
  'promotions.offers': [{ key: 'sem', label: 'Semaine', days: 7, priceMad: 200, priority: 5 }],
  'payments.expiryMinutes': 30, 'academy.payments': { online: true, waitlistPayHours: 24 },
  'listings.defaultContactMode': 'wisal', 'organizations.autoPublishAfterApproval': false, 'security.staffMfaRequired': true, 'promotions.maxFeatured': 2, 'legal.termsVersion': 'v1',
  'finance.indicativeRates': { credit: { min: 4, max: 7 }, leasing: { min: 5, max: 8 }, maxDebtRatio: 0.4, updatedLabel: 'Décembre' },
  'finance.documentsChecklist': { installed: ['CIN'], installing: ['Diplôme'], student: ['Carte'] },
  'transfer.valuation': { revenueMultipleLow: 0.5, revenueMultipleHigh: 1, seniorityBonusPerYear: 0.01, seniorityBonusMax: 0.1, chairBonus: 0.02 },
  'transfer.feeFormulas': { active: 'forfait', formulas: [{ key: 'forfait', label: 'Forfait', fixedFeeMad: 1000, successFeePercent: 0, description: 'd' }] },
  'projects.formalities': { published: false, reviewedBy: 'Premier relecteur', items: [{ title: 'Point fictif', description: '', authority: '', url: '', verifiedAt: '', kinds: [], published: false }] },
  'equip.pricing': { globalCoefficient: 1, roundTo: 10 }, 'equip.allMedicalDental': { enabled: false },
  'career.applicationReminderDays': 7,
  'geo.providers': { mode: 'auto', thresholdPct: 80, caps: { dynamic_maps: 1000, autocomplete_requests: 1000, place_details_essentials: 1000, geocoding: 1000 } },
  'emails.retentionMonths': 12,
  'storage.images': { quality: 80, thumbQuality: 75, maxPx: 1600 }, 'storage.limits': { imageMb: 10, documentMb: 25, cvMb: 5, labFileMb: 50, videoMb: 80 },
  'storage.documents': { compressPdf: true, pdfImageMaxPx: 2500, pdfJpegQuality: 80, optimizeImages: true, compress3d: true, dedupe: true }, 'storage.retention': { cvApplicationMonths: 0, tempHours: 24, unusedMediaDays: 0 },
  'trash.retentionDays': 30, 'audit.retentionMonths': 60,
  'supply.seller': { name: 'Vendeur', legalMentions: '', contactEmail: '', contactPhone: '' }, 'supply.shipping': { freeThresholdCents: 0, defaultFeeCents: 100 }, 'supply.checkout': { cod: true, cmi: true, quoteValidityDays: 30 }, 'supply.vat': { defaultRateBp: 2000, shippingRateBp: 2000 },
});
const PARAMETRES = () => page(import('@/app/(admin)/parametres/page'));
const FOURNITURES = () => page(import('@/app/(admin)/supply/reglages/page'));

/** `autre` : ce que le collègue change d'abord (absent si le réglage n'a qu'une valeur). `sien` : le même champ, changé ensuite. */
type Reglage = { onglet: string | null; id: string; valeur: string; option?: boolean; cle: string; autre?: Doc; mien: unknown; sien: unknown; libelle: string; encore?: string };
const PACK = { key: 'p10', label: 'Pack dix', credits: 10, priceMad: 100 };
const LISTE: [nom: string, r: Reglage][] = [
  ['contact', { onglet: 'Société et contact', id: 'contact_email', valeur: 'moi@a.ma', cle: 'contact.public', autre: { phone: '+212 6 00 00 00 00' }, mien: { phone: '+212 6 00 00 00 00', email: 'moi@a.ma', privacyEmail: 'b@a.ma', hours: bi('9 h') }, sien: { email: 'lui@a.ma' }, encore: 'moi2@a.ma', libelle: 'E-mail de contact' }],
  ['boutons WhatsApp', { onglet: 'Société et contact', id: 'whatsapp_include', valeur: '/immo', cle: 'whatsapp.widget', autre: { paymentButton: false }, mien: { enabled: true, paymentButton: false, number: '+212 6 61 94 31 27', messages: { page: 'p', listing: 'l', order: 'o', payment: 'p' }, include: ['/immo'], exclude: [] }, sien: { include: ['/supply'] }, encore: '/lab', libelle: 'Pages où le bouton flottant s’affiche (une adresse par ligne ; « / » = tout le site)' }],
  ['délais par rubrique', { onglet: 'CRM et délais', id: 'delais_immo', valeur: '60', cle: 'leads.slaMinutes', autre: { transfer: 300 }, mien: { immo: 60, transfer: 300 }, sien: { immo: 90 }, encore: '45', libelle: 'Immobilier' }],
  ['heures ouvrées', { onglet: 'CRM et délais', id: 'heures_from_1', valeur: '8', cle: 'leads.businessHours', autre: { days: { ...jours(9, 18), 2: [10, 20] }, holidays: ['2027-01-11'] }, mien: { days: { 1: [8, 18], 2: [10, 20] }, holidays: ['2027-01-11'], timeZone: 'Africa/Casablanca' }, sien: { days: { 1: [7, 18], 2: [10, 20] } }, encore: '6', libelle: 'De (h)' }],
  ['heures de première réponse', { onglet: 'CRM et délais', id: 'premiere-reponse_targetMinutes', valeur: '60', cle: 'leads.responseHours', autre: { days: jours(8, 17) }, mien: { days: jours(8, 17), holidays: [], timeZone: 'Africa/Casablanca', targetMinutes: 60 }, sien: { targetMinutes: 90 }, encore: '45', libelle: 'Objectif (minutes ouvrées)' }],
  ['demandes en double', { onglet: 'CRM et délais', id: 'doublons_duplicateWindowHours', valeur: '48', cle: 'leads.duplicateWindowHours', mien: 48, sien: 12, encore: '72', libelle: 'Regrouper les demandes identiques pendant (heures)' }],
  ['crédits offerts', { onglet: 'Crédits', id: 'credits_welcome', valeur: '8', cle: 'credits.welcome', mien: 8, sien: 9, encore: '7', libelle: 'Crédits de bienvenue' }],
  ['packs de crédits', { onglet: 'Crédits', id: 'packs_packs_0_label', valeur: 'Pack dix', cle: 'credits.packs', mien: [PACK], sien: [{ ...PACK, priceMad: 90 }], encore: 'Pack de dix', libelle: 'Packs de crédits' }],
  ['formules À la une', { onglet: 'Paiements en ligne', id: 'offres_offers_0_label', valeur: '7 jours', cle: 'promotions.offers', mien: [{ key: 'sem', label: '7 jours', days: 7, priceMad: 200, priority: 5 }], sien: [], encore: 'Sept jours', libelle: 'Formules « À la une »' }],
  ['validité d’un paiement', { onglet: 'Paiements en ligne', id: 'cmi_expiry', valeur: '45', cle: 'payments.expiryMinutes', mien: 45, sien: 20, encore: '50', libelle: 'Validité d’un paiement en attente (minutes)' }],
  ['formations payantes', { onglet: 'Paiements en ligne', id: 'formations_waitlistPayHours', valeur: '48', cle: 'academy.payments', autre: { online: false }, mien: { online: false, waitlistPayHours: 48 }, sien: { waitlistPayHours: 12 }, encore: '36', libelle: 'Délai de paiement après une place libérée (heures)' }],
  ['annonces et structures', { onglet: 'Annonces et sécurité', id: 'annonces_mode', valeur: 'Direct : téléphone de l’annonceur visible', option: true, cle: 'listings.defaultContactMode', mien: 'direct', sien: 'wisal', libelle: 'Mode de contact des nouvelles annonces' }],
  ['encart À la une', { onglet: 'Annonces et sécurité', id: 'encart_max', valeur: '3', cle: 'promotions.maxFeatured', mien: 3, sien: 1, encore: '0', libelle: 'Annonces « À la une » affichées' }],
  ['version des conditions', { onglet: 'Annonces et sécurité', id: 'conditions_version', valeur: 'v2', cle: 'legal.termsVersion', mien: 'v2', sien: 'v3', encore: 'v4', libelle: 'Version à faire accepter' }],
  ['taux indicatifs', { onglet: 'Financement', id: 'taux_label', valeur: 'Janvier', cle: 'finance.indicativeRates', autre: { credit: { min: 3, max: 6 } }, mien: { credit: { min: 3, max: 6 }, leasing: { min: 5, max: 8 }, maxDebtRatio: 0.4, updatedLabel: 'Janvier' }, sien: { updatedLabel: 'Février' }, encore: 'Mars', libelle: 'Mention affichée' }],
  ['pièces à fournir', { onglet: 'Financement', id: 'pieces_installed', valeur: 'CIN\nBilan', cle: 'finance.documentsChecklist', autre: { student: ['Carte', 'RIB'] }, mien: { installed: ['CIN', 'Bilan'], installing: ['Diplôme'], student: ['Carte', 'RIB'] }, sien: { installed: ['Passeport'] }, encore: 'CIN', libelle: 'Praticien installé (une pièce par ligne)' }],
  ['estimation d’un cabinet', { onglet: 'Cession de cabinets', id: 'estimation_revenueMultipleHigh', valeur: '2', cle: 'transfer.valuation', autre: { chairBonus: 0.05 }, mien: { revenueMultipleLow: 0.5, revenueMultipleHigh: 2, seniorityBonusPerYear: 0.01, seniorityBonusMax: 0.1, chairBonus: 0.05 }, sien: { revenueMultipleHigh: 3 }, encore: '4', libelle: 'Multiple haut' }],
  ['formules d’accompagnement', { onglet: 'Cession de cabinets', id: 'accompagnement_formulas_0_label', valeur: 'Forfait simple', cle: 'transfer.feeFormulas', mien: { active: 'forfait', formulas: [{ key: 'forfait', label: 'Forfait simple', fixedFeeMad: 1000, successFeePercent: 0, description: 'd' }] }, sien: { formulas: [{ key: 'forfait', label: 'Forfait', fixedFeeMad: 5, successFeePercent: 0, description: 'd' }] }, encore: 'Forfait unique', libelle: 'Formules' }],
  ['démarches d’un projet', { onglet: 'Projets de cabinet', id: 'demarches_reviewedBy', valeur: 'Relecteur fictif', cle: 'projects.formalities', autre: { items: [] }, mien: { published: false, reviewedBy: 'Relecteur fictif', items: [] }, sien: { reviewedBy: 'Autre relecteur' }, encore: 'Troisième', libelle: 'Liste validée par (nom et qualité, jamais montrés au client)' }],
  ['prix d’équipement', { onglet: 'Équipement', id: 'prix-equipement_roundTo', valeur: '50', cle: 'equip.pricing', autre: { globalCoefficient: 1.2 }, mien: { globalCoefficient: 1.2, roundTo: 50 }, sien: { roundTo: 100 }, encore: '20', libelle: 'Arrondir les prix à (MAD)' }],
  ['relance de candidature', { onglet: 'Emploi', id: 'candidatures_days', valeur: '10', cle: 'career.applicationReminderDays', mien: 10, sien: 5, encore: '12', libelle: 'Relance d’une candidature sans réponse (jours)' }],
  ['cartes', { onglet: 'Cartes', id: 'cartes_thresholdPct', valeur: '70', cle: 'geo.providers', autre: { mode: 'selfhosted' }, mien: { mode: 'selfhosted', thresholdPct: 70, caps: { dynamic_maps: 1000, autocomplete_requests: 1000, place_details_essentials: 1000, geocoding: 1000 } }, sien: { thresholdPct: 60 }, encore: '50', libelle: 'Seuil de bascule (% du quota gratuit)' }],
  ['journal des e-mails', { onglet: 'E-mails', id: 'journal-emails_months', valeur: '24', cle: 'emails.retentionMonths', mien: 24, sien: 6, encore: '18', libelle: 'Durée de conservation (mois)' }],
  ['tailles des envois', { onglet: 'Stockage', id: 'tailles_cvMb', valeur: '8', cle: 'storage.limits', autre: { imageMb: 5 }, mien: { imageMb: 5, documentMb: 25, cvMb: 8, labFileMb: 50, videoMb: 80 }, sien: { cvMb: 3 }, encore: '9', libelle: 'CV' }],
  ['documents', { onglet: 'Stockage', id: 'documents_pdfJpegQuality', valeur: '85', cle: 'storage.documents', autre: { dedupe: false }, mien: { compressPdf: true, pdfImageMaxPx: 2500, pdfJpegQuality: 85, optimizeImages: true, compress3d: true, dedupe: false }, sien: { pdfJpegQuality: 70 }, encore: '75', libelle: 'Qualité des photos dans les PDF' }],
  ['conservation', { onglet: 'Stockage', id: 'conservation_tempHours', valeur: '48', cle: 'storage.retention', autre: { unusedMediaDays: 90 }, mien: { cvApplicationMonths: 0, tempHours: 48, unusedMediaDays: 90 }, sien: { tempHours: 12 }, encore: '36', libelle: 'Fichiers temporaires abandonnés : effacer après (heures)' }],
  ['corbeille et journal d’audit', { onglet: 'Stockage', id: 'corbeille_trashDays', valeur: '45', cle: 'trash.retentionDays', mien: 45, sien: 60, encore: '50', libelle: 'Corbeille : contenus restaurables pendant (jours)' }],
  ['vendeur des Fournitures', { onglet: null, id: 'vendeur_name', valeur: 'Vendeur A', cle: 'supply.seller', autre: { contactPhone: '0600000000' }, mien: { name: 'Vendeur A', legalMentions: '', contactEmail: '', contactPhone: '0600000000' }, sien: { name: 'Vendeur B' }, encore: 'Vendeur C', libelle: 'Raison sociale affichée' }],
  ['TVA des Fournitures', { onglet: null, id: 'tva_defaultRateBp', valeur: '14 %', option: true, cle: 'supply.vat', autre: { shippingRateBp: 1000 }, mien: { defaultRateBp: 1400, shippingRateBp: 1000 }, sien: { defaultRateBp: 700 }, libelle: 'Taux des nouveaux produits' }],
  ['paiement et devis', { onglet: null, id: 'paiement_quoteValidityDays', valeur: '15', cle: 'supply.checkout', autre: { cod: false }, mien: { cod: false, cmi: true, quoteValidityDays: 15 }, sien: { quoteValidityDays: 60 }, encore: '20', libelle: 'Validité des devis (jours)' }],
];
const base = () => etat.donnees[REGLAGES] as Doc;
/** Le collègue change le réglage : quelques champs, ou toute la valeur. */
const collegue = (cle: string, v: unknown) => void (base()[cle] = v && typeof v === 'object' && !Array.isArray(v) ? { ...(base()[cle] as Doc), ...(v as Doc) } : v);

describe('chaque réglage : le travail d’un collègue reste, le même champ est un conflit nommé', { timeout: 180_000 }, () => {
  it.each(LISTE)('%s', async (_n, r) => {
    etat.donnees = { [REGLAGES]: reglages() };
    afficher(await (r.onglet ? PARAMETRES() : FOURNITURES()));
    if (r.onglet) await cliquer(r.onglet);
    await waitFor(() => expect(document.getElementById(r.id)).toBeTruthy(), { timeout: 40_000 });
    if (!r.option) await pret(r.id);
    const put = [['PUT', `${REGLAGES}/${r.cle}`, { value: r.mien }]];
    if (r.option) await choisir(r.id, r.valeur);
    else saisir(r.id, r.valeur);
    if (r.autre) collegue(r.cle, r.autre);
    if (r.option && !r.autre) {
      // Choix entre deux valeurs : si le collègue l'a changé aussi, c'est la même ; il ne peut pas y avoir de conflit
      enregistrer(r.id);
      return waitFor(() => expect(envois()).toEqual(put), { timeout: 20_000 });
    }
    if (!r.option) {
      enregistrer(r.id);
      await waitFor(() => expect(envois()).toEqual(put), { timeout: 20_000 });
      etat.appels.length = 0;
      saisir(r.id, r.encore!);
    }
    collegue(r.cle, r.sien);
    enregistrer(r.id);
    await refusNomme(r.libelle);
    expect(envois()).toEqual([]);
  });
});

describe('heures ouvrées : jour fermé par un collègue pendant que j’en change l’heure (E18)', { timeout: 120_000 }, () => {
  it('conflit dit, au lieu de « Aucune modification »', async () => {
    etat.donnees = { [REGLAGES]: reglages() };
    afficher(await PARAMETRES());
    await cliquer('CRM et délais');
    await pret('heures_from_1');
    saisir('heures_from_1', '8');
    collegue('leads.businessHours', { days: { 2: [9, 18] } });
    enregistrer('heures_from_1');
    expect(await screen.findByText(/votre changement n’a plus d’effet/, {}, { timeout: 20_000 })).toBeTruthy();
    expect(envois()).toEqual([]);
  });
});

describe('même valeur saisie des deux côtés, et autre chose changé par le collègue (F8)', { timeout: 120_000 }, () => {
  it('aucune modification à enregistrer, sans parler de conflit ; sa version s’affiche', async () => {
    etat.donnees = { [REGLAGES]: reglages() };
    afficher(await PARAMETRES());
    await cliquer('Crédits');
    await pret('credits_welcome');
    saisir('credits_welcome', '8');
    Object.assign(base(), { 'credits.welcome': 8, 'credits.referral.sponsor': 9 });
    enregistrer('credits_welcome');
    expect(await screen.findByText('Aucune modification à enregistrer', {}, { timeout: 20_000 })).toBeTruthy();
    expect(envois()).toEqual([]);
    await waitFor(() => expect((document.getElementById('credits_sponsor') as HTMLInputElement).value).toBe('9'), { timeout: 20_000 });
  });
});

type Fenetre = { chemin: string; doc: () => Doc; rendre: () => Promise<ReactNode>; ouvrir: () => Promise<unknown>; id: string; valeur: string; libelle: string; autre: (d: Doc) => void; meme: (d: Doc) => void; envoi: [string, string, unknown] };
const un = (x: Doc) => ({ items: [x] });
const premier = (d: Doc) => (d.items as Doc[])[0]!;
const CRM = () => page(import('@/app/(admin)/crm/configuration/page'));
const FENETRES: [nom: string, f: Fenetre][] = [
  ['motif de perte', { chemin: '/api/admin/crm/config/lost-reasons', doc: () => un({ id: 'm1', key: 'prix', label: 'Prix', excludeFromConversion: false, recontactAfterDays: 30, active: true }), rendre: CRM, ouvrir: async () => (await cliquer('Motifs de perte'), cliquer('Modifier')), id: 'label', valeur: 'Trop cher', libelle: 'Libellé', autre: (d) => void (premier(d).recontactAfterDays = 90), meme: (d) => void (premier(d).label = 'Budget'), envoi: ['POST', '/api/admin/crm/config/lost-reasons', { key: 'prix', label: 'Trop cher', excludeFromConversion: false, recontactAfterDays: 90, active: true }] }],
  ['règle d’attribution', { chemin: '/api/admin/crm/config/routing-rules', doc: () => un({ id: 'r1', rubric: 'immo', city: 'Fès', assigneeIds: ['u1'], priority: 10, active: true }), rendre: CRM, ouvrir: async () => (await cliquer('Attribution automatique'), cliquer('Modifier')), id: 'priority', valeur: '20', libelle: 'Priorité', autre: (d) => void (premier(d).assigneeIds = ['u1', 'u2']), meme: (d) => void (premier(d).priority = 5), envoi: ['PATCH', '/api/admin/crm/config/routing-rules/r1', { rubric: 'immo', city: 'Fès', assigneeIds: ['u1', 'u2'], priority: 20, active: true }] }],
  ['newsletter', { chemin: '/api/admin/automations/newsletter', doc: () => un({ id: 'n1', period: '2026-12', subject: 'Objet A', body: '<p>Texte A</p>', status: 'draft', sentAt: null, recipients: 0 }), rendre: () => ((etat.adresse = 'onglet=newsletter'), page(import('@/app/(admin)/automatisations/page'))), ouvrir: () => cliquer('Modifier'), id: 'subject', valeur: 'Mon objet', libelle: 'Objet', autre: (d) => void (premier(d).body = '<p>Texte du collègue</p>'), meme: (d) => void (premier(d).subject = 'Objet du collègue'), envoi: ['PUT', '/api/admin/automations/newsletter/n1', { subject: 'Mon objet', body: '<p>Texte du collègue</p>' }] }],
  ['modèle d’e-mail', { chemin: '/api/admin/cms/email-templates', doc: () => ({ groups: { compte: 'Compte' }, items: [{ key: 'accueil', group: 'compte', label: 'Accueil', when: 'À l’inscription', audience: 'user', vars: [], hasButton: true, default: { subject: 'Bienvenue', preheader: '', body: '<p>Texte A</p>', buttonLabel: 'Ouvrir' }, custom: null }] }), rendre: () => page(import('@/app/(admin)/cms/emails/page')), ouvrir: () => cliquer('Modifier'), id: 'subject', valeur: 'Bonjour', libelle: 'Objet', autre: (d) => void (premier(d).custom = { subject: 'Bienvenue', preheader: 'Aperçu du collègue', body: '<p>Texte A</p>', buttonLabel: 'Ouvrir', updatedAt: 'v2' }), meme: (d) => void (premier(d).custom = { subject: 'Salut', preheader: '', body: '<p>Texte A</p>', buttonLabel: 'Ouvrir', updatedAt: 'v2' }), envoi: ['PUT', '/api/admin/cms/email-templates/accueil', { subject: 'Bonjour', preheader: 'Aperçu du collègue', body: '<p>Texte A</p>', buttonLabel: 'Ouvrir' }] }],
  ['métadonnées d’actualité', { chemin: '/api/admin/media/articles/art1/meta', doc: () => ({ pageId: 'art1', categoryId: null, tags: [], tagItems: [], sources: [{ label: 'OMS', url: 'https://who.int' }], featured: false, updatedAt: 'v1' }), rendre: () => page(import('@/app/(admin)/media/page')), ouvrir: () => cliquer('Article ouvert'), id: 'sources_0_label', valeur: 'OMS, 2026', libelle: 'Sources', autre: (d) => void (d.featured = true), meme: (d) => void (d.sources = []), envoi: ['PUT', '/api/admin/media/articles/art1/meta', { categoryId: null, tags: [], sources: [{ label: 'OMS, 2026', url: 'https://who.int' }], featured: true }] }],
];
describe('fenêtres et fiches envoyées en entier', { timeout: 180_000 }, () => {
  const ouvrir = async (f: Fenetre) => {
    etat.donnees = {
      '/api/admin/crm/config/stages': { items: [] },
      '/api/admin/automations': { items: [], proMode: true, guards: { weeklyCapPerUser: 2, conversionWindowDays: 7 }, openTracking: false },
      '/api/admin/cms/pages': { items: [{ id: 'art1', title: 'Article ouvert', status: 'published', updatedAt: '2026-12-01T10:00:00Z' }] },
      [f.chemin]: f.doc(),
    };
    afficher(await f.rendre());
    await f.ouvrir();
    await pret(f.id);
    saisir(f.id, f.valeur);
  };
  it.each(FENETRES)('%s : le changement du collègue reste', async (_n, f) => {
    await ouvrir(f);
    f.autre(etat.donnees[f.chemin] as Doc);
    enregistrer(f.id);
    await waitFor(() => expect(envois()).toEqual([f.envoi]), { timeout: 20_000 });
  });
  it.each(FENETRES)('%s : même champ, conflit nommé, second essai accepté', async (_n, f) => {
    await ouvrir(f);
    f.meme(etat.donnees[f.chemin] as Doc);
    enregistrer(f.id);
    await refusNomme(f.libelle);
    expect(envois()).toEqual([]);
    enregistrer(f.id);
    await waitFor(() => expect(envois()).toHaveLength(1), { timeout: 20_000 });
  });
});
