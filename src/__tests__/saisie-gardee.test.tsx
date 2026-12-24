// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { afficher, installerNavigateur, type Appel } from './aide/ecran';

/**
 * Chaque écran d'édition : (1) une relecture en échec garde la saisie, et c'est elle qui est enregistrée (E2) ;
 * (2) une relecture qui rapporte des changements garde la saisie, met à jour le reste et le signale.
 */
type Doc = Record<string, unknown>;
let donnees: Record<string, Doc> = {};
let panne = false;
const appels: Appel[] = [];
const PERMS = ['can_manage_settings', 'can_manage_users', 'can_erase_accounts', 'can_moderate', 'can_manage_content', 'can_edit_content', 'can_view_stats', 'can_manage_catalog', 'can_manage_notifications', 'can_manage_accounts', 'can_manage_leads', 'can_manage_orders'];
const recherche = { valeur: '' };
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(recherche.valeur), useRouter: () => ({ replace() {}, push() {} }), usePathname: () => '/' }));
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return {
    ...real,
    api: vi.fn(async (path: string, init?: { method?: string; body?: unknown }) => {
      if (init?.method || init?.body) {
        appels.push({ path, method: init.method ?? 'POST', body: init.body });
        return structuredClone(donnees['/api/admin/emails/usage'] ?? {}); // seul écran qui réutilise la réponse
      }
      if (path === '/api/auth/me') return { id: 'u', kind: 'staff', mfaEnabled: true, staffPermissions: PERMS };
      if (path === '/api/content/dictionary') return { texts: {}, lists: {} };
      if (path === '/api/lab/meta') return { workCategories: {}, workTypes: {}, materials: {} };
      if (panne) throw new real.ApiError(503, 'ERROR', 'Panne momentanée.');
      if (donnees[path]) return structuredClone(donnees[path]);
      return { items: [], total: 0 };
    }),
  };
});
beforeAll(installerNavigateur);
beforeEach(() => {
  panne = false;
  recherche.valeur = '';
  appels.length = 0;
});
afterEach(cleanup);

const SAISIE = 'Saisie en cours de rédaction, assez longue pour être valide';
const champ = (id: string) => {
  const el = [...document.querySelectorAll<HTMLInputElement>('form input[id], form textarea[id]')].find((e) => e.id === id || e.id.endsWith(`_${id}`));
  if (!el) throw new Error(`champ « ${id} » pas encore affiché`);
  return el;
};
const cliquer = async (texte: string) => fireEvent.click((await screen.findAllByText(texte, {}, { timeout: 40_000 }))[0]!);
const bi = (fr: string) => ({ fr, ar: 'نص' });

type Cas = {
  nom: string;
  chemin: string;
  doc: () => Doc;
  rendre: () => Promise<ReactNode>;
  ouvrir?: () => Promise<unknown>;
  /** Champ saisi (identifiant), valeur, libellé attendu dans le signalement. */
  id: string;
  valeur?: string;
  libelle?: string;
  /** Changement fait ailleurs : même champ, et un autre champ qui doit suivre. */
  ailleurs?: (d: Doc) => void;
  autre?: [id: string, valeur: string];
};
const editeur = async <P extends object>(mod: Promise<Record<string, unknown>>, nom: string, props: P) => {
  const C = (await mod)[nom] as React.ComponentType<P>;
  return <C {...props} />;
};
const page = async (mod: Promise<{ default: React.ComponentType }>) => {
  const { default: P } = await mod;
  return <P />;
};
const LONG = 'Texte enregistré, assez long pour passer les contrôles de longueur du formulaire de cette fiche.';
const onChanged = () => undefined;

const FICHES: Cas[] = [
  {
    nom: 'Annonce', chemin: '/api/admin/content/listings/a1', id: 'title', libelle: 'Titre', autre: ['city', 'Rabat'],
    doc: () => ({ id: 'a1', slug: 's', rubric: 'transfer', status: 'published', transaction: 'full_sale', category: 'general', title: 'Cabinet à céder à Fès', description: `${LONG} ${LONG}`, city: 'Fès', district: null, addressPrivate: null, lat: null, lng: null, placeId: null, price: 100000, priceUnit: null, surfaceM2: null, details: {}, ownerName: 'A', ownerEmail: 'a@a.ma', organizationName: null, updatedAt: 'v1', photoItems: [], trash: null, impact: {}, tags: [] }),
    rendre: () => editeur(import('@/components/content/listing-editor'), 'ListingEditor', { id: 'a1', onChanged }),
    ailleurs: (d) => Object.assign(d, { title: 'Titre corrigé par un collègue', city: 'Rabat', updatedAt: 'v2' }),
  },
  {
    nom: 'Compte', chemin: '/api/admin/accounts/users/u1', id: 'lastName', libelle: 'Nom', autre: ['firstName', 'Salma'],
    doc: () => ({ id: 'u1', email: 'a@a.ma', firstName: 'Lina', lastName: 'K', phone: '0612345678', accountType: 'practitioner', status: 'active', deletionRequestedAt: null, organizationItems: [], listings: 0, publishedListings: 0 }),
    rendre: () => editeur(import('@/components/accounts/accounts'), 'AccountEditor', { id: 'u1', onChanged }),
    ailleurs: (d) => Object.assign(d, { lastName: 'Alami', firstName: 'Salma' }),
  },
  {
    nom: 'Structure', chemin: '/api/admin/accounts/organizations/o1', id: 'name', libelle: 'Nom', autre: ['city', 'Rabat'],
    doc: () => ({ id: 'o1', name: 'Cabinet A', type: 'cabinet', city: 'Fès', verificationStatus: 'approved', memberItems: [] }),
    rendre: () => editeur(import('@/components/accounts/accounts'), 'OrgEditor', { id: 'o1', onChanged }),
    ailleurs: (d) => Object.assign(d, { name: 'Cabinet B', city: 'Rabat' }),
  },
  {
    nom: 'Formation', chemin: '/api/admin/content/courses/c1', id: 'title', libelle: 'Titre', autre: ['trainers', 'Dr B'],
    doc: () => ({ id: 'c1', slug: 'c', title: 'Implantologie avancée', summary: LONG, description: LONG, objectives: [], theme: 'implantology', audiences: ['dentist'], level: 'all', format: 'in_person', language: 'fr', durationHours: 8, trainers: 'Dr A', accreditation: null, elearningPrice: null, elearningUrl: null, status: 'published', organizationId: null, organizationName: 'Wisal', updatedAt: 'v1', tags: [], sessions: [], trash: null, impact: {} }),
    rendre: () => editeur(import('@/components/content/content-courses'), 'CourseEditor', { id: 'c1', onChanged }),
    ailleurs: (d) => Object.assign(d, { title: 'Titre du collègue', trainers: 'Dr B', updatedAt: 'v2' }),
  },
  {
    nom: 'Professionnel', chemin: '/api/admin/content/pros/p1', id: 'headline', libelle: 'Accroche', autre: ['website', 'https://b.ma'],
    doc: () => ({ id: 'p1', slug: 'p', organizationName: 'Atelier', rubrics: ['design'], headline: 'Architecte de cabinets', description: LONG, services: [], cities: ['Fès'], priceMinMad: null, priceMaxMad: null, priceUnit: null, yearsExperience: null, dentalProjectsCount: null, website: 'https://a.ma', status: 'published', updatedAt: 'v1', members: [], photoItems: [], trash: null, forwards: 0 }),
    rendre: () => editeur(import('@/components/content/content-pros'), 'ProEditor', { id: 'p1', onChanged }),
    ailleurs: (d) => Object.assign(d, { headline: 'Accroche du collègue', website: 'https://b.ma', updatedAt: 'v2' }),
  },
  {
    nom: 'Laboratoire', chemin: '/api/lab/my-labs/l1/profile', id: 'description', libelle: 'Présentation', autre: ['website', 'https://b.ma'],
    doc: () => ({ organization: { id: 'l1', name: 'Labo', city: null, verificationStatus: 'approved' }, profile: { description: LONG, workTypes: [], materials: [], citiesServed: [], turnaroundDays: null, acceptsDigital: true, phone: null, website: 'https://a.ma', published: false, slug: 'l' }, photos: [] }),
    rendre: () => editeur(import('@/components/content/lab-profiles'), 'LabEditor', { orgId: 'l1', onChanged }),
    ailleurs: (d) => Object.assign(d.profile as Doc, { description: 'Présentation du collègue, plus longue.', website: 'https://b.ma' }),
  },
  {
    nom: 'Référencement', chemin: '/api/admin/seo/rubrics', id: 'title', libelle: 'Titre SEO', autre: ['description', 'Description du collègue'],
    doc: () => ({ immo: { title: 'Titre A', description: 'Description A' } }),
    rendre: () => page(import('@/app/(admin)/cms/referencement/page')),
    ouvrir: () => cliquer('Pages des rubriques'),
    ailleurs: (d) => void (d.immo = { title: 'Titre du collègue', description: 'Description du collègue' }),
  },
  {
    nom: 'Actualités, métadonnées', chemin: '/api/admin/media/articles/art1/meta', id: 'sources_0_label', libelle: 'Sources',
    doc: () => ({ pageId: 'art1', categoryId: null, tags: [], tagItems: [], sources: [{ label: 'OMS', url: 'https://who.int' }], featured: false, updatedAt: 'v1' }),
    rendre: () => page(import('@/app/(admin)/media/page')),
    ouvrir: () => cliquer('Article ouvert'),
    ailleurs: (d) => void (d.sources = [{ label: 'Source du collègue', url: 'https://b.ma' }]),
  },
  {
    nom: 'Menu', chemin: '/api/admin/cms/menus/header', id: 'items_0_label', valeur: 'Accueil en cours', libelle: 'Liens du menu',
    doc: () => ({ items: [{ label: 'Accueil', href: '/' }], exists: true, updatedAt: null, draft: null, draftUpdatedAt: null, draftUpdatedById: null }),
    rendre: () => page(import('@/app/(admin)/cms/menus/page')),
    ailleurs: (d) => void (d.items = [{ label: 'Lien du collègue', href: '/b' }]),
  },
  {
    nom: 'Libellé', chemin: '/api/admin/dictionary/entries/site.x', id: 'fr', libelle: 'Français', autre: ['ar', 'نص'],
    doc: () => ({ key: 'site.x', kind: 'text', label: 'Phrase', groupLabel: 'Site', value: { fr: 'Texte A', ar: '' }, default: { fr: 'Texte A' }, modified: false, version: 1, max: 200 }),
    rendre: () => page(import('@/app/(admin)/cms/libelles/page')),
    ouvrir: () => cliquer('Modifier'),
    ailleurs: (d) => void (d.value = { fr: 'Texte du collègue', ar: 'نص' }),
  },
  {
    nom: 'Média', chemin: '/api/admin/mediatheque/m1', id: 'title', libelle: 'Titre (pour retrouver le fichier)', autre: ['alt', 'Texte alternatif du collègue'],
    doc: () => ({ id: 'm1', key: 'cms/x', kind: 'image', title: 'Fauteuil', alt: 'Fauteuil', focalX: 50, focalY: 50, width: 1, height: 1, bytes: 1, version: 1, createdAt: '2026-12-01T10:00:00Z', usages: { pages: [], settings: [], count: 0 } }),
    rendre: () => page(import('@/app/(admin)/cms/medias/page')),
    ouvrir: () => cliquer('Vignette'),
    ailleurs: (d) => Object.assign(d, { title: 'Titre du collègue', alt: 'Texte alternatif du collègue' }),
  },
  {
    nom: 'Mesure d’audience', chemin: '/api/admin/stats/status', id: 'searchConsole_siteUrl', libelle: 'Propriété Search Console', autre: ['searchConsole_inspectPages', '7'],
    doc: () => ({ tracking: { enabled: true, pageviews: true, webVitals: true, webVitalsSamplePct: 10, respectDoNotTrack: true, excludeStaff: true, excludeExamples: true, disabledEvents: [], hosts: ['wisal.ma'], retentionMonths: 12, cacheMinutes: 5, searchConsole: { siteUrl: 'sc-domain:wisal.ma', inspectPages: 5, cacheMinutes: 60 }, weeklyReport: true }, collecte: { configured: true, health: [] }, umami: { connected: true }, dashboardUrl: null, purge: true, searchConsole: { connected: true, serviceAccount: 'x' }, catalog: [] }),
    rendre: () => editeur(import('@/components/stats/settings-tab'), 'SettingsTab', { canEdit: true }),
    ailleurs: (d) => void ((d.tracking as Doc).searchConsole = { siteUrl: 'https://b.ma/', inspectPages: 7, cacheMinutes: 60 }),
  },
  {
    nom: 'Automatisation', chemin: '/api/admin/automations/panier', id: 'bellTitle', libelle: 'Titre', autre: ['bellBody', 'Texte du collègue'],
    doc: () => ({ key: 'panier', group: 'business', label: 'Panier', description: 'd', trigger: 't', audience: 'user', priority: 'business', cadence: 'hourly', channels: ['bell'], defaultChannel: 'bell', paramFields: [], defaultParams: {}, prefCategory: null, capped: false, managedBy: null, conversion: null, templateKey: null, templateVars: [], hasBell: true, teamCategory: null, config: { key: 'panier', enabled: true, channel: 'bell', params: {}, bellTitle: 'Titre A', bellBody: 'Texte A', customized: false }, effective: { email: false, bell: true }, stats: { days: 30, triggered: 0, sent: 0, actions: 0, emailed: 0, belled: 0, skippedPref: 0, skippedCap: 0, skippedChannel: 0, opened: 0, converted: 0, lastRunAt: null }, proMode: true, template: null, defaultTemplate: null, defaultBell: null, recent: [] }),
    rendre: () => ((recherche.valeur = 'regle=panier'), page(import('@/app/(admin)/automatisations/page'))),
    ailleurs: (d) => Object.assign(d.config as Doc, { bellTitle: 'Titre du collègue', bellBody: 'Texte du collègue' }),
  },
  {
    nom: 'Plafonds d’e-mails', chemin: '/api/admin/emails/usage', id: 'monthlyCap', valeur: '2222', libelle: 'Plafond par mois', autre: ['dailyCap', '90'],
    doc: () => ({ config: { proMode: false, dailyCap: 100, monthlyCap: 3000, engagementDeferPct: 70, marketingDeferPct: 50, alertPct: 80 }, day: { period: 'j', count: 0, cap: 100, pct: 0 }, month: { period: 'm', count: 0, cap: 3000, pct: 0 }, deferred: 0, history: [] }),
    rendre: () => page(import('@/app/(admin)/emails/page')),
    ailleurs: (d) => Object.assign(d.config as Doc, { monthlyCap: 2500, dailyCap: 90 }),
  },
];
/** Écrans de réglages : le formulaire n'est jamais rechargé après l'ouverture, seule la relecture en échec les concernait. */
const REGLAGES: Cas[] = [
  {
    nom: 'Paramètres', chemin: '/api/admin/settings', id: 'name',
    doc: () => ({
      'company.identity': { name: 'ALL MEDICAL', legalForm: bi('SARL'), capitalMad: 1, rcNumber: '1', rcCity: bi('Meknès'), rcCourt: bi('Tribunal'), address: bi('Rue 13'), publicationDirector: bi('M. C'), ice: '', taxId: '' },
      'contact.public': { phone: '+212 6 61 94 31 27', email: 'a@a.ma', privacyEmail: 'b@a.ma', hours: bi('9 h') },
      'whatsapp.widget': { enabled: true, paymentButton: true, number: '+212 6 61 94 31 27', messages: { page: 'p', listing: 'l', order: 'o', payment: 'p' }, include: ['/'], exclude: [] },
    }),
    rendre: () => page(import('@/app/(admin)/parametres/page')),
  },
  {
    nom: 'Réglages Fournitures', chemin: '/api/admin/settings', id: 'name',
    doc: () => ({ 'supply.seller': { name: 'Vendeur', legalMentions: '', contactEmail: '', contactPhone: '' }, 'supply.shipping': { freeThresholdCents: 0, defaultFeeCents: 100 }, 'supply.checkout': { cod: true, cmi: true, quoteValidityDays: 30 }, 'supply.vat': { defaultRateBp: 2000, shippingRateBp: 2000 } }),
    rendre: () => page(import('@/app/(admin)/supply/reglages/page')),
  },
];

const ouvrir = async (c: Cas) => {
  donnees = {
    [c.chemin]: c.doc(),
    '/api/admin/cms/pages': { items: [{ id: 'art1', title: 'Article ouvert', status: 'published', updatedAt: '2026-12-01T10:00:00Z' }] },
    '/api/admin/dictionary/entries': { items: [{ key: 'site.x', kind: 'text', label: 'Phrase', groupLabel: 'Site', value: { fr: 'Texte A' }, default: { fr: 'Texte A' }, modified: false }] },
    '/api/admin/mediatheque': { total: 1, items: [{ id: 'm1', key: 'cms/x', kind: 'image', title: 'Vignette', alt: 'v', focalX: 50, focalY: 50, usages: 0 }] },
    '/api/admin/seo/missing': { rubricsWithoutDescription: [], items: [] },
    '/api/admin/automations': { items: [], proMode: true, guards: { weeklyCapPerUser: 2, conversionWindowDays: 7 }, openTracking: false },
  };
  donnees[c.chemin] = c.doc();
  const { client } = afficher(await c.rendre());
  await c.ouvrir?.();
  await waitFor(() => champ(c.id), { timeout: 40_000 });
  // ProForm affiche les valeurs juste après les champs
  await waitFor(() => expect(champ(c.id).value).not.toBe(''), { timeout: 40_000 });
  fireEvent.change(champ(c.id), { target: { value: c.valeur ?? SAISIE } });
  return client;
};

/** Relit tout ce qui est affiché, puis laisse l'écran se mettre à jour. */
const relire = (client: Awaited<ReturnType<typeof ouvrir>>) =>
  act(async () => {
    await client.refetchQueries({ type: 'active' });
    await new Promise((r) => setTimeout(r, 100));
  });

describe('relecture en échec : la saisie reste et c’est elle qui est enregistrée (E2)', { timeout: 120_000 }, () => {
  it.each([...FICHES, ...REGLAGES].map((c) => [c.nom, c] as const))('%s', async (_n, c) => {
    const client = await ouvrir(c);
    panne = true;
    await relire(client);
    expect(champ(c.id).value).toBe(c.valeur ?? SAISIE);
    // Un réglage envoyé en entier est relu juste avant (E15) : l'envoi attend que l'API réponde de nouveau
    panne = false;
    const formulaire = champ(c.id).closest('form')!;
    const bouton = [...formulaire.querySelectorAll('button')].find((b) => /Enregistrer/.test(b.textContent ?? '')) ?? [...document.querySelectorAll('.ant-drawer-footer button')].find((b) => /Enregistrer/.test(b.textContent ?? ''));
    fireEvent.click(bouton!);
    await waitFor(() => expect(JSON.stringify(appels.map((a) => a.body))).toContain(c.valeur ?? SAISIE), { timeout: 20_000 });
  });
});

describe('API en panne au moment d’enregistrer un réglage envoyé en entier (E15)', { timeout: 120_000 }, () => {
  it('rien ne part, c’est dit, et la saisie reste', async () => {
    const c = REGLAGES[0]!;
    await ouvrir(c);
    panne = true;
    fireEvent.click([...champ(c.id).closest('form')!.querySelectorAll('button')].find((b) => /Enregistrer/.test(b.textContent ?? ''))!);
    expect(await screen.findByText('Panne momentanée.', {}, { timeout: 20_000 })).toBeTruthy();
    expect(appels).toEqual([]);
    expect(champ(c.id).value).toBe(SAISIE);
  });
});

describe('fiche changée ailleurs : saisie gardée, reste mis à jour, changement signalé', { timeout: 120_000 }, () => {
  it.each(FICHES.map((c) => [c.nom, c] as const))('%s', async (_n, c) => {
    const client = await ouvrir(c);
    c.ailleurs!(donnees[c.chemin]!);
    await relire(client);
    const avis = await screen.findByTestId('saisie-gardee', {}, { timeout: 20_000 });
    expect(champ(c.id).value).toBe(c.valeur ?? SAISIE);
    expect(avis.textContent).toContain(c.libelle);
    if (c.autre) expect(champ(c.autre[0]).value).toBe(c.autre[1]);
    // Reprendre la version enregistrée
    fireEvent.click(screen.getByText('Prendre la version enregistrée'));
    await waitFor(() => expect(champ(c.id).value).not.toBe(c.valeur ?? SAISIE));
    expect(screen.queryByTestId('saisie-gardee')).toBeNull();
  });

  it('rechargement sans autre changement (statut, photo) : saisie gardée, aucun avertissement', async () => {
    const c = FICHES[0]!;
    const client = await ouvrir(c);
    Object.assign(donnees[c.chemin]!, { status: 'archived', updatedAt: 'v2' });
    await relire(client);
    expect(champ('title').value).toBe(SAISIE);
    expect(screen.queryByTestId('saisie-gardee')).toBeNull();
  });
});

describe('produit Équipement : fiche mal chargée', { timeout: 120_000 }, () => {
  it('rien n’est enregistré, et c’est dit', async () => {
    const { ProductForm } = await import('@/components/equip/product-form');
    panne = true;
    afficher(<ProductForm product={{ id: 'e1', slug: 'e', name: 'Autoclave', sku: null, brand: null, model: null, condition: 'new', priceMode: 'quote', basePrice: null, coefficient: null, featured: false } as never} trigger={<button>ouvrir</button>} onSaved={() => undefined} />);
    fireEvent.click(screen.getByText('ouvrir'));
    expect(await screen.findByText(/Fiche non chargée, rien ne sera enregistré/, {}, { timeout: 40_000 })).toBeTruthy();
    const nom = await waitFor(() => champ('name'), { timeout: 5_000 }).catch(() => null);
    if (nom) {
      fireEvent.change(nom, { target: { value: SAISIE } });
      fireEvent.click(screen.getByRole('button', { name: /Enregistrer/ }));
      await new Promise((r) => setTimeout(r, 1000));
    }
    expect(appels).toEqual([]);
  });
});
