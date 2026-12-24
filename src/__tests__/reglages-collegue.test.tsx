// @vitest-environment jsdom
import { useQuery } from '@tanstack/react-query';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { afficher, installerNavigateur, type Appel } from './aide/ecran';

/**
 * Réglages et fiches envoyés en entier (E15) : ce qu'un collègue a changé depuis l'ouverture reste ; le même champ changé des
 * deux côtés est nommé, et rien ne part.
 */
type Doc = Record<string, unknown>;
let donnees: Record<string, unknown> = {};
const appels: Appel[] = [];
const PERMS = ['can_manage_settings', 'can_manage_users', 'can_view_stats', 'can_manage_notifications', 'can_manage_leads', 'can_manage_catalog', 'can_edit_content'];
const recherche = { valeur: '' };
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(recherche.valeur), useRouter: () => ({ replace() {}, push() {} }), usePathname: () => '/' }));
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: vi.fn(async (path: string, init?: { method?: string; body?: unknown }) => {
    if (init?.method || init?.body) {
      appels.push({ path, method: init.method ?? 'POST', body: structuredClone(init.body) });
      return structuredClone(donnees['/api/admin/emails/usage'] ?? {});
    }
    if (path === '/api/auth/me') return { id: 'u', kind: 'staff', mfaEnabled: true, staffPermissions: PERMS };
    if (path === '/api/content/dictionary') return { texts: {}, lists: {} };
    if (path === '/api/admin/stockage/usage') return { measuredAt: '2026-12-20T08:00:00Z', totals: { public: 1, private: 1, quarantine: 0 }, folders: [], documents: { count: 0, originalBytes: 0, storedBytes: 0, sharedFiles: 0 } };
    if (path === '/api/lab/meta') return { workCategories: {}, workTypes: {}, materials: {} };
    return structuredClone(donnees[path] ?? { items: [], total: 0 });
  }),
}));
const { api } = await import('@/lib/api');
beforeAll(installerNavigateur);
beforeEach(() => {
  recherche.valeur = '';
  appels.length = 0;
});
afterEach(cleanup);

const page = async (mod: Promise<{ default: React.ComponentType }>) => {
  const { default: P } = await mod;
  return <P />;
};
const composant = async <P extends object>(mod: Promise<Record<string, unknown>>, nom: string, props: P) => {
  const C = (await mod)[nom] as React.ComponentType<P>;
  return <C {...props} />;
};
/** Réglages lus comme dans l'écran Paramètres. */
function AvecReglages({ rendu }: { rendu: (s: Doc) => ReactNode }) {
  const q = useQuery({ queryKey: ['settings'], queryFn: () => api<Doc>('/api/admin/settings') });
  return q.data ? rendu(q.data) : null;
}
const cliquer = async (texte: string, i = 0) => fireEvent.click((await screen.findAllByText(texte, {}, { timeout: 40_000 }))[i]!);
const champ = (id: string) => {
  const el = [...document.querySelectorAll<HTMLInputElement>('form input[id], form textarea[id]')].find((e) => e.id === id || e.id.endsWith(`_${id}`));
  if (!el) throw new Error(`champ « ${id} » pas encore affiché`);
  return el;
};
const item = (d: Doc) => (d.items as Doc[])[0]!;
const un = (x: Doc) => ({ items: [x] });
const LONG = 'Présentation du laboratoire, assez longue pour être publiée.';

type Cas = {
  nom: string;
  chemin: string;
  doc: () => Doc;
  rendre: () => Promise<ReactNode>;
  ouvrir?: () => Promise<unknown>;
  id: string;
  valeur: string;
  libelle: string;
  /** Un collègue change un autre champ, ou le même. */
  autre: (d: Doc) => void;
  meme: (d: Doc) => void;
  envoi: [method: string, path: string, body: unknown];
};
const identite = () => ({ name: 'ALL MEDICAL', legalForm: { fr: 'SARL', ar: 'x' }, capitalMad: 1, rcNumber: '1', rcCity: { fr: 'Meknès', ar: 'x' }, rcCourt: { fr: 'Tribunal', ar: 'x' }, address: { fr: 'Rue 13', ar: 'x' }, publicationDirector: { fr: 'M. C', ar: 'x' }, ice: '', taxId: '' });
const societe = () => ({ 'company.identity': identite(), 'contact.public': { phone: '+212 6 61 94 31 27', email: 'a@a.ma', privacyEmail: 'b@a.ma', hours: { fr: '9 h', ar: 'x' } }, 'whatsapp.widget': { enabled: true, paymentButton: true, number: '+212 6 61 94 31 27', messages: { page: 'p', listing: 'l', order: 'o', payment: 'p' }, include: ['/'], exclude: [] } });
const tracking = () => ({ enabled: true, pageviews: true, webVitals: true, webVitalsSamplePct: 10, respectDoNotTrack: true, excludeStaff: true, excludeExamples: true, disabledEvents: [], hosts: ['wisal.ma'], retentionMonths: 12, cacheMinutes: 5, searchConsole: { siteUrl: 'sc-domain:wisal.ma', inspectPages: 5, cacheMinutes: 60 }, weeklyReport: true });
const regle = () => ({ key: 'panier', group: 'business', label: 'Panier', description: 'd', trigger: 't', audience: 'user', priority: 'business', cadence: 'hourly', channels: ['bell'], defaultChannel: 'bell', paramFields: [], defaultParams: {}, prefCategory: null, capped: false, managedBy: null, conversion: null, templateKey: null, templateVars: [], hasBell: true, teamCategory: null, config: { key: 'panier', enabled: true, channel: 'bell', params: {}, bellTitle: 'Titre A', bellBody: 'Texte A', customized: false }, effective: { email: false, bell: true }, stats: { days: 30, triggered: 0, sent: 0, actions: 0, emailed: 0, belled: 0, skippedPref: 0, skippedCap: 0, skippedChannel: 0, opened: 0, converted: 0, lastRunAt: null }, proMode: true, template: null, defaultTemplate: null, defaultBell: null, recent: [] });
const autos = () => ({ guards: { weeklyCapPerUser: 2, conversionWindowDays: 7 }, welcomeTips: { dentiste: { profil: 'Dentiste', d3: 'Conseil trois', d7: 'Conseil sept', link: '/immo' } }, backup: { configured: false } });
const plafonds = () => ({ proMode: false, dailyCap: 100, monthlyCap: 3000, engagementDeferPct: 70, marketingDeferPct: 50, alertPct: 80 });
const role = () => ({ id: 'r1', key: 'vente', name: 'Vente', description: 'Texte', relations: ['staff', 'sales'], members: 1 });
const etape = () => ({ id: 's2', key: 'quote', label: 'Devis', position: 2, kind: 'open', countsAsContact: false, active: true, isSystem: false });
const labo = () => ({ description: LONG, workTypes: [], materials: [], citiesServed: [], turnaroundDays: null, acceptsDigital: true, phone: null, website: 'https://a.ma', published: false, slug: 'l' });
const sans = (o: Doc, ...cles: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !cles.includes(k)));

const CAS: Cas[] = [
  {
    nom: 'Paramètres, société', chemin: '/api/admin/settings', doc: societe, rendre: () => page(import('@/app/(admin)/parametres/page')),
    id: 'name', valeur: 'NOUVEAU NOM', libelle: 'Raison sociale',
    autre: (d) => void ((d['company.identity'] as Doc).rcNumber = '999'), meme: (d) => void ((d['company.identity'] as Doc).name = 'NOM DU COLLÈGUE'),
    envoi: ['PUT', '/api/admin/settings/company.identity', { value: { ...identite(), name: 'NOUVEAU NOM', rcNumber: '999' } }],
  },
  {
    nom: 'Paramètres, stockage', chemin: '/api/admin/settings', id: 'maxPx', valeur: '1200', libelle: 'Plus grand côté conservé (pixels)',
    doc: () => ({ 'storage.images': { quality: 80, thumbQuality: 75, maxPx: 1600 }, 'storage.limits': { imageMb: 10, documentMb: 25, cvMb: 5, labFileMb: 50, videoMb: 80 }, 'storage.documents': { compressPdf: true, pdfImageMaxPx: 2500, pdfJpegQuality: 80, optimizeImages: true, compress3d: true, dedupe: true }, 'storage.retention': { cvApplicationMonths: 0, tempHours: 24, unusedMediaDays: 0 } }),
    rendre: async () => { const { StockageTab } = await import('@/components/ops/stockage-tab'); return <AvecReglages rendu={(s) => <StockageTab s={s} />} />; },
    autre: (d) => void ((d['storage.images'] as Doc).quality = 90), meme: (d) => void ((d['storage.images'] as Doc).maxPx = 2000),
    envoi: ['PUT', '/api/admin/settings/storage.images', { value: { quality: 90, thumbQuality: 75, maxPx: 1200 } }],
  },
  {
    nom: 'Réglages Fournitures', chemin: '/api/admin/settings', id: 'freeMad', valeur: '500', libelle: 'Livraison offerte dès (MAD)',
    doc: () => ({ 'supply.seller': { name: 'Vendeur', legalMentions: '', contactEmail: '', contactPhone: '' }, 'supply.shipping': { freeThresholdCents: 10_000, defaultFeeCents: 100 }, 'supply.checkout': { cod: true, cmi: true, quoteValidityDays: 30 }, 'supply.vat': { defaultRateBp: 2000, shippingRateBp: 2000 } }),
    rendre: () => page(import('@/app/(admin)/supply/reglages/page')),
    autre: (d) => void ((d['supply.shipping'] as Doc).defaultFeeCents = 4500), meme: (d) => void ((d['supply.shipping'] as Doc).freeThresholdCents = 90_000),
    envoi: ['PUT', '/api/admin/settings/supply.shipping', { value: { freeThresholdCents: 50_000, defaultFeeCents: 4500 } }],
  },
  {
    nom: 'Ville de livraison', chemin: '/api/admin/supply/shipping-cities', doc: () => un({ id: 'v1', city: 'Fès', feeCents: 3000, active: true }), rendre: () => page(import('@/app/(admin)/supply/reglages/page')), ouvrir: () => cliquer('Modifier'),
    id: 'feeMad', valeur: '50', libelle: 'Frais de livraison', autre: (d) => void (item(d).active = false), meme: (d) => void (item(d).feeCents = 1000),
    envoi: ['PUT', '/api/admin/supply/shipping-cities/v1', { city: 'Fès', feeCents: 5000, active: false }],
  },
  {
    nom: 'Mesure d’audience', chemin: '/api/admin/stats/status', id: 'searchConsole_siteUrl', valeur: 'https://a.ma/', libelle: 'Propriété Search Console',
    doc: () => ({ tracking: tracking(), collecte: { configured: true, health: [] }, umami: { connected: true }, dashboardUrl: null, purge: true, searchConsole: { connected: true, serviceAccount: 'x' }, catalog: [] }),
    rendre: () => composant(import('@/components/stats/settings-tab'), 'SettingsTab', { canEdit: true }),
    autre: (d) => void ((d.tracking as Doc).retentionMonths = 24), meme: (d) => void (((d.tracking as Doc).searchConsole as Doc).siteUrl = 'https://b.ma/'),
    envoi: ['PUT', '/api/admin/stats/settings', { value: { ...tracking(), retentionMonths: 24, searchConsole: { siteUrl: 'https://a.ma/', inspectPages: 5, cacheMinutes: 60 } } }],
  },
  {
    nom: 'Automatisation', chemin: '/api/admin/automations/panier', doc: regle, rendre: () => ((recherche.valeur = 'regle=panier'), page(import('@/app/(admin)/automatisations/page'))),
    id: 'bellTitle', valeur: 'Mon titre', libelle: 'Titre', autre: (d) => void Object.assign(d.config as Doc, { enabled: false, bellBody: 'Texte du collègue' }), meme: (d) => void ((d.config as Doc).bellTitle = 'Titre du collègue'),
    envoi: ['PATCH', '/api/admin/automations/panier', { bellTitle: 'Mon titre' }],
  },
  {
    nom: 'Garde-fous', chemin: '/api/admin/automations/settings', doc: autos, rendre: () => ((recherche.valeur = 'onglet=reglages'), page(import('@/app/(admin)/automatisations/page'))),
    id: 'weeklyCapPerUser', valeur: '5', libelle: 'Relances au plus par utilisateur et par semaine', autre: (d) => void ((d.guards as Doc).conversionWindowDays = 30), meme: (d) => void ((d.guards as Doc).weeklyCapPerUser = 9),
    envoi: ['PUT', '/api/admin/automations/settings/guards', { weeklyCapPerUser: 5, conversionWindowDays: 30 }],
  },
  {
    nom: 'Conseils d’accueil', chemin: '/api/admin/automations/settings', doc: autos, rendre: () => ((recherche.valeur = 'onglet=reglages'), page(import('@/app/(admin)/automatisations/page'))),
    id: 'tips_dentiste_d3', valeur: 'Mon conseil', libelle: 'Conseil J+3', autre: (d) => void (((d.welcomeTips as Doc).dentiste as Doc).link = '/supply'), meme: (d) => void (((d.welcomeTips as Doc).dentiste as Doc).d3 = 'Conseil du collègue'),
    envoi: ['PUT', '/api/admin/automations/settings/welcomeTips', { dentiste: { profil: 'Dentiste', d3: 'Mon conseil', d7: 'Conseil sept', link: '/supply' } }],
  },
  {
    nom: 'Plafonds d’e-mails', chemin: '/api/admin/emails/usage', doc: () => ({ config: plafonds(), day: { period: 'j', count: 0, cap: 100, pct: 0 }, month: { period: 'm', count: 0, cap: 3000, pct: 0 }, deferred: 0, history: [] }), rendre: () => page(import('@/app/(admin)/emails/page')),
    id: 'monthlyCap', valeur: '2222', libelle: 'Plafond par mois', autre: (d) => void ((d.config as Doc).alertPct = 60), meme: (d) => void ((d.config as Doc).monthlyCap = 1000),
    envoi: ['PUT', '/api/admin/emails/quota', { ...plafonds(), monthlyCap: 2222, alertPct: 60 }],
  },
  {
    nom: 'Rôle de l’équipe', chemin: '/api/admin/roles', doc: () => un(role()), rendre: () => page(import('@/app/(admin)/equipe/page')), ouvrir: async () => (await cliquer('Rôles personnalisés'), cliquer('Modifier')),
    id: 'name', valeur: 'Vente Fès', libelle: 'Nom du rôle', autre: (d) => void (item(d).relations = ['staff']), meme: (d) => void (item(d).name = 'Nom du collègue'),
    envoi: ['PUT', '/api/admin/roles/r1', { key: 'vente', name: 'Vente Fès', description: 'Texte', relations: ['staff'] }],
  },
  {
    nom: 'Étape du CRM', chemin: '/api/admin/crm/config/stages', doc: () => un(etape()), rendre: () => page(import('@/app/(admin)/crm/configuration/page')), ouvrir: () => cliquer('Modifier'),
    id: 'label', valeur: 'Devis envoyé', libelle: 'Libellé', autre: (d) => void Object.assign(item(d), { position: 7, active: false }), meme: (d) => void (item(d).label = 'Libellé du collègue'),
    envoi: ['POST', '/api/admin/crm/config/stages', { ...sans(etape(), 'id', 'isSystem'), label: 'Devis envoyé', position: 7, active: false }],
  },
  {
    nom: 'Libellé du site', chemin: '/api/admin/dictionary/entries/site.x', id: 'fr', valeur: 'Mon texte', libelle: 'Français',
    doc: () => ({ key: 'site.x', kind: 'text', label: 'Phrase', groupLabel: 'Site', value: { fr: 'Texte A', ar: 'نص' }, default: { fr: 'Texte A' }, modified: false, version: 1, max: 200 }),
    rendre: () => page(import('@/app/(admin)/cms/libelles/page')), ouvrir: () => cliquer('Modifier'),
    autre: (d) => void ((d.value as Doc).ar = 'جديد'), meme: (d) => void ((d.value as Doc).fr = 'Texte du collègue'),
    envoi: ['PUT', '/api/admin/dictionary/entries/site.x', { value: { fr: 'Mon texte', ar: 'جديد' } }],
  },
  {
    nom: 'Fiche laboratoire', chemin: '/api/lab/my-labs/l1/profile', id: 'description', valeur: `Ma ${LONG}`, libelle: 'Présentation',
    doc: () => ({ organization: { id: 'l1', name: 'Labo', city: null, verificationStatus: 'approved' }, profile: labo(), photos: [] }),
    rendre: () => composant(import('@/components/content/lab-profiles'), 'LabEditor', { orgId: 'l1', onChanged: () => undefined }),
    autre: (d) => void ((d.profile as Doc).website = 'https://b.ma'), meme: (d) => void ((d.profile as Doc).description = 'Présentation du collègue.'),
    envoi: ['PUT', '/api/lab/my-labs/l1/profile', { ...sans(labo(), 'slug'), description: `Ma ${LONG}`, website: 'https://b.ma' }],
  },
];

const ouvrir = async (c: Cas) => {
  donnees = {
    '/api/admin/automations': { items: [], proMode: true, guards: { weeklyCapPerUser: 2, conversionWindowDays: 7 }, openTracking: false },
    '/api/admin/dictionary/entries': { items: [{ key: 'site.x', kind: 'text', label: 'Phrase', groupLabel: 'Site', value: { fr: 'Texte A' }, default: { fr: 'Texte A' }, modified: false }] },
    [c.chemin]: c.doc(),
  };
  afficher(await c.rendre());
  await c.ouvrir?.();
  await waitFor(() => expect(champ(c.id).value).not.toBe(''), { timeout: 40_000 });
  fireEvent.change(champ(c.id), { target: { value: c.valeur } });
};
const enregistrer = (id: string) => {
  const el = champ(id);
  const zone = el.closest('.ant-modal') ?? el.closest('form')!;
  const dans = (z: ParentNode) => [...z.querySelectorAll('button')].find((b) => /Enregistrer/.test(b.textContent ?? ''));
  fireEvent.click(dans(zone) ?? dans(document.querySelector('.ant-drawer-footer')!)!);
};
const envois = () => appels.map((a) => [a.method, a.path, a.body]);

describe('un collègue a changé autre chose depuis l’ouverture : son travail reste (E15)', { timeout: 120_000 }, () => {
  it.each(CAS.map((c) => [c.nom, c] as const))('%s', async (_n, c) => {
    await ouvrir(c);
    c.autre(donnees[c.chemin] as Doc);
    enregistrer(c.id);
    await waitFor(() => expect(envois()).toEqual([c.envoi]), { timeout: 20_000 });
  });
});

describe('un collègue a changé le même champ : rien ne part, le champ est nommé, un second essai garde la saisie (E15)', { timeout: 120_000 }, () => {
  it.each(CAS.map((c) => [c.nom, c] as const))('%s', async (_n, c) => {
    await ouvrir(c);
    c.meme(donnees[c.chemin] as Doc);
    enregistrer(c.id);
    expect((await screen.findByText(/quelqu’un d’autre a modifié/, {}, { timeout: 20_000 })).textContent).toContain(`« ${c.libelle} »`);
    expect(envois()).toEqual([]);
    // Un montant se réaffiche avec ses décimales
    expect(champ(c.id).value.replace(/\.00$/, '')).toBe(c.valeur);
    enregistrer(c.id);
    await waitFor(() => expect(envois()).toHaveLength(1), { timeout: 20_000 });
  });
});

describe('équipe et notifications (E15)', { timeout: 120_000 }, () => {
  it('droits d’un membre : le rôle ajouté par un collègue reste', async () => {
    const membre = { id: 'm1', email: 'a@a.ma', firstName: 'Sara', lastName: 'K', status: 'active', mfaEnabled: true, lastLoginAt: null, relations: ['staff'], roles: [] as Doc[] };
    donnees = { '/api/admin/staff': un(membre), '/api/admin/roles': un(role()) };
    afficher(await page(import('@/app/(admin)/equipe/page')));
    fireEvent.click((await screen.findAllByText('Droits', { selector: 'a' }, { timeout: 40_000 }))[0]!);
    const case_ = await waitFor(() => {
      const el = document.querySelector<HTMLInputElement>('.ant-modal input[type=checkbox][value=sales]');
      if (!el) throw new Error('droits pas encore affichés');
      return el;
    }, { timeout: 40_000 });
    item(donnees['/api/admin/staff'] as Doc).roles = [{ id: 'r1', name: 'Vente' }];
    fireEvent.click(case_);
    fireEvent.click([...document.querySelectorAll<HTMLButtonElement>('.ant-modal button')].find((b) => /Enregistrer/.test(b.textContent ?? ''))!);
    await waitFor(() => expect(envois()).toHaveLength(1), { timeout: 20_000 });
    const body = appels[0]!.body as { relations: string[]; roleIds: string[] };
    expect([[...body.relations].sort(), body.roleIds]).toEqual([['sales', 'staff'], ['r1']]);
  });

  it('catégorie de notifications : le destinataire ajouté par un collègue reste', async () => {
    donnees = { '/api/admin/team-notifications/settings': { categories: [{ category: 'new_lead', label: 'Nouveaux leads', enabled: true, recipients: ['a@wisal.ma'] }], warnings: [] } };
    const mod = await import('@/app/(admin)/notifications/page');
    recherche.valeur = 'onglet=reglages';
    afficher(<mod.default />);
    const carte = await screen.findByTestId('card-new_lead', {}, { timeout: 40_000 });
    const interrupteur = carte.querySelector<HTMLButtonElement>('button[role=switch]')!;
    ((donnees['/api/admin/team-notifications/settings'] as Doc).categories as Doc[])[0]!.recipients = ['a@wisal.ma', 'b@wisal.ma'];
    fireEvent.click(interrupteur);
    fireEvent.click([...carte.querySelectorAll('button')].find((b) => /Enregistrer/.test(b.textContent ?? ''))!);
    await waitFor(() => expect(envois()).toEqual([['PUT', '/api/admin/team-notifications/settings/new_lead', { enabled: false, recipients: ['a@wisal.ma', 'b@wisal.ma'] }]]), { timeout: 20_000 });
  });
});
