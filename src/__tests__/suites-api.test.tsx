// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur, type Appel } from './aide/ecran';

/**
 * Nouveautés de l'API (lot B5, étape 2), et repli avec l'API d'avant. `api` simulée : `nouvelle` = l'API connaît les nouveaux
 * champs ; sinon ses schémas stricts refusent tout champ inconnu, comme la vraie.
 */
let nouvelle = true;
let role: string[] = [];
let donnees: Record<string, unknown> = {};
let refus: Record<string, () => Error> = {};
const appels: Appel[] = [];
const NOUVEAUX = ['seenStage', 'expectedStock'];
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace() {}, push() {} }), usePathname: () => '/', useParams: () => ({ id: 'l1' }) }));
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  const api = async (path: string, init?: { method?: string; body?: Record<string, unknown>; query?: Record<string, unknown> }) => {
    appels.push({ path, method: init?.method ?? (init?.body ? 'POST' : 'GET'), body: init?.body && JSON.parse(JSON.stringify(init.body)), query: init?.query });
    if (path === '/api/auth/me') return { id: 'u', kind: 'staff', mfaEnabled: true, staffPermissions: role };
    if (path === '/api/content/dictionary') return { texts: {}, lists: {} };
    if (refus[path]) throw refus[path]();
    return structuredClone(donnees[path] ?? { items: [], total: 0 });
  };
  const apiWithNewFields = async (path: string, init: { method?: string; body: Record<string, unknown> }, fields: string[]) => {
    expect(fields.every((f) => NOUVEAUX.includes(f))).toBe(true);
    return api(path, nouvelle ? init : { ...init, body: Object.fromEntries(Object.entries(init.body).filter(([k]) => !fields.includes(k))) });
  };
  return { ...real, api: vi.fn(api), apiWithNewFields };
});
const { ApiError } = await import('@/lib/api');
beforeAll(installerNavigateur);
beforeEach(() => {
  nouvelle = true;
  role = ['can_moderate', 'can_manage_leads', 'can_manage_catalog', 'can_manage_settings'];
  donnees = {};
  refus = {};
  appels.length = 0;
});
afterEach(cleanup);
const page = async (mod: Promise<{ default: React.ComponentType }>) => {
  const { default: P } = await mod;
  afficher(<P />);
};
const trouver = (texte: string | RegExp) => screen.findByText(texte, {}, { timeout: 40_000 });
const lectures = (path: string) => appels.filter((a) => a.path === path && a.method === 'GET').length;

describe('fiches professionnelles à modérer', { timeout: 120_000 }, () => {
  const fiche = { id: 'p1', slug: 'atelier', organizationName: 'Atelier Atlas', verified: true, rubrics: ['design'], headline: 'Architecte', description: 'Texte', cities: ['Fès'], services: [], status: 'pending', rejectionReason: null, submittedAt: null, website: null, yearsExperience: null, dentalProjectsCount: null };
  const ouvrir = async (photos?: unknown[]) => {
    role = ['can_moderate'];
    donnees['/api/admin/designbuild/profiles'] = { total: 1, items: [{ ...fiche, ...(photos ? { photos } : {}) }] };
    await page(import('@/app/(admin)/design-build/page'));
    fireEvent.click(await trouver('Atelier Atlas'));
    await trouver('Publier la fiche');
  };
  it('les photos sont affichées, avec leur légende', async () => {
    await ouvrir([1, 2].map((n) => ({ id: `ph${n}`, caption: n === 1 ? 'Accueil du cabinet' : null, small: `http://media.test/${n}-sm.webp`, large: `http://media.test/${n}-lg.webp`, width: 4, height: 3 })));
    expect(await trouver('Photos (2)')).toBeTruthy();
    expect(screen.getAllByRole('img', { name: /du professionnel|Accueil du cabinet/ }).map((i) => i.getAttribute('src'))).toEqual(['http://media.test/1-sm.webp', 'http://media.test/2-sm.webp']);
    expect(screen.getByText('Accueil du cabinet')).toBeTruthy();
  });
  it('photos non fournies par l’API : dit clairement, publication bloquée', async () => {
    await ouvrir();
    expect(await trouver('Photos non chargées')).toBeTruthy();
    expect((screen.getByText('Publier la fiche').closest('button') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('demandes : étape affichée envoyée avec le déplacement', { timeout: 120_000 }, () => {
  const etapes = [['new', 'Nouveau', 'open'], ['quote', 'Devis', 'open'], ['lost', 'Perdu', 'lost']].map(([key, label, kind], i) => ({ id: `s${i}`, key, label, kind, position: i, countsAsContact: false, active: true, isSystem: i === 0 }));
  const demande = { id: 'l1', reference: 'D-1', rubric: 'immo', type: 'devis', city: 'Fès', stage: 'new', stageLabel: 'Nouveau', stageKind: 'open', assigneeId: null, slaDueAt: '2099-01-01T00:00:00Z', firstContactAt: null, createdAt: '2026-12-01T10:00:00Z', partnerConsentAt: null, message: null, source: null, data: {}, guestName: 'Lina K', guestEmail: 'a@a.ma', guestPhone: '0600000000', requester: null, recontactAt: null, events: [], labels: [] };
  const deplacer = async () => {
    donnees['/api/admin/crm/config/stages'] = { items: etapes };
    donnees['/api/admin/crm/leads/l1'] = demande;
    await page(import('@/app/(admin)/crm/[id]/page'));
    const choix = await waitFor(() => {
      const el = [...document.querySelectorAll('.ant-select')].find((x) => x.textContent?.includes('Nouveau'));
      if (!el) throw new Error('étape pas encore affichée');
      return el;
    }, { timeout: 40_000 });
    fireEvent.mouseDown(choix.querySelector('.ant-select-selector, .ant-select-content') ?? choix);
    fireEvent.click(await waitFor(() => {
      const o = [...document.querySelectorAll('.ant-select-item-option')].find((x) => x.textContent === 'Devis');
      if (!o) throw new Error('liste pas encore ouverte');
      return o;
    }, { timeout: 20_000 }));
    await trouver('Passer à « Devis »');
    fireEvent.click(screen.getByText('Confirmer'));
  };
  const envoi = () => appels.filter((a) => a.path.endsWith('/stage')).map((a) => a.body);

  it('nouvelle API : seenStage envoyé ; ancienne : la même demande sans ce champ', async () => {
    await deplacer();
    await waitFor(() => expect(envoi()).toEqual([{ stage: 'quote', seenStage: 'new' }]), { timeout: 20_000 });
    cleanup();
    appels.length = 0;
    nouvelle = false;
    await deplacer();
    await waitFor(() => expect(envoi()).toEqual([{ stage: 'quote' }]), { timeout: 20_000 });
  });

  it('409 STAGE_CHANGED : la demande est relue, la fenêtre se ferme, et c’est dit', async () => {
    refus['/api/admin/crm/leads/l1/stage'] = () => new ApiError(409, 'STAGE_CHANGED', 'Cette demande a changé d’étape depuis son affichage : rechargez la page.');
    await deplacer();
    expect(await trouver(/quelqu’un d’autre a déplacé cette demande/i)).toBeTruthy();
    await waitFor(() => expect(lectures('/api/admin/crm/leads/l1')).toBe(2), { timeout: 20_000 });
    await waitFor(() => expect([...document.querySelectorAll('.ant-modal')].filter((m) => !/-leave/.test(m.className) && !m.closest('[style*="display: none"]'))).toEqual([]), { timeout: 20_000 });
  });

  it('étape désactivée : le refus de l’API est affiché et la fenêtre reste ouverte', async () => {
    donnees['/api/admin/crm/config/stages'] = { items: [etapes[1]] };
    await page(import('@/app/(admin)/crm/configuration/page'));
    fireEvent.click(await trouver('Modifier'));
    await waitFor(() => expect(screen.getAllByRole('switch')).toHaveLength(2), { timeout: 40_000 });
    fireEvent.click(screen.getAllByRole('switch')[1]!);
    const { api } = await import('@/lib/api');
    const simulee = vi.mocked(api).getMockImplementation()!;
    vi.mocked(api).mockImplementation(async (path, init) => {
      if (init?.body) throw new ApiError(409, 'STAGE_IN_USE', 'Des demandes ouvertes sont à cette étape : déplacez-les avant de la désactiver.');
      return simulee(path, init);
    });
    fireEvent.click(screen.getByRole('button', { name: /Enregistrer/ }));
    expect(await trouver(/Des demandes ouvertes sont à cette étape/)).toBeTruthy();
    expect(screen.getByText('Modifier « Devis »')).toBeTruthy();
    vi.mocked(api).mockImplementation(simulee);
  });
});

describe('Équipement ouvert à la modération', { timeout: 120_000 }, () => {
  const produit = (id: string, status: string) => ({ id, slug: id, name: `Fauteuil ${id}`, brand: null, model: null, sku: null, condition: 'used', priceMode: 'shown', price: 1000, sellerType: 'practitioner', sellerName: 'Dr A', status });
  const LISTE = '/api/admin/equip/products';
  it('modérateur : décision possible, aucune action du catalogue, vendeur « Wisal » jamais demandé', async () => {
    role = ['can_moderate'];
    donnees[LISTE] = { items: [produit('a', 'pending_review'), produit('b', 'draft'), produit('c', 'published')] };
    await page(import('@/app/(admin)/equip/produits/page'));
    expect(await trouver('Vérifier et publier')).toBeTruthy();
    expect(screen.getByText('Refuser')).toBeTruthy();
    for (const t of ['Nouveau produit', 'Corbeille', 'Modifier / photos', 'Envoyer en vérification']) expect(screen.queryByText(t), t).toBeNull();
    expect(appels.filter((a) => a.path === LISTE).every((a) => a.query?.seller !== 'wisal')).toBe(true);
  });
  it('modérateur, API d’avant : refus expliqué au lieu d’une liste vide', async () => {
    role = ['can_moderate'];
    refus[LISTE] = () => new ApiError(403, 'FORBIDDEN', 'Accès refusé.');
    await page(import('@/app/(admin)/equip/produits/page'));
    expect(await trouver(/ne vous est pas encore ouverte/)).toBeTruthy();
  });
  it('catalogue : toutes les actions restent', async () => {
    role = ['can_manage_catalog'];
    donnees[LISTE] = { items: [produit('b', 'draft')] };
    await page(import('@/app/(admin)/equip/produits/page'));
    expect(await trouver('Modifier / photos')).toBeTruthy();
    for (const t of ['Nouveau produit', 'Envoyer en vérification']) expect(screen.getByText(t)).toBeTruthy();
  });
});

describe('bons de laboratoire', { timeout: 120_000 }, () => {
  it('le détail d’un bon n’appelle ni les messages ni les liens des pièces, refusés à l’équipe', async () => {
    donnees['/api/admin/lab/orders'] = { total: 1, items: [{ id: 'o1', reference: 'LAB-1', workTypeLabel: 'Couronne', status: 'sent', statusLabel: 'Envoyé', dueDate: null, createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:00:00Z', lab: { id: 'l', name: 'Labo', city: null, verified: true }, dentistName: 'Dr A' }] };
    donnees['/api/lab/orders/o1'] = { order: { id: 'o1', reference: 'LAB-1', patientRef: 'P-7', workTypeLabel: 'Couronne', teeth: ['11'], materialLabel: null, shadeSystem: null, shade: null, dueDate: null, status: 'sent', cancelReason: null, createdAt: '2026-12-01T10:00:00Z' }, lab: null, dentist: null, events: [], files: [{ id: 'f1' }] };
    await page(import('@/app/(admin)/lab/page'));
    fireEvent.click(await trouver('Bons de travail'));
    fireEvent.click(await trouver('LAB-1'));
    expect(await trouver('P-7')).toBeTruthy();
    expect(screen.getByText(/1 fichier\(s\) joint\(s\)/)).toBeTruthy();
    expect(appels.map((a) => a.path).filter((p) => /messages|\/link|\/files/.test(p))).toEqual([]);
  });
});

describe('réglage des demandes en double', { timeout: 120_000 }, () => {
  const CRM = { 'leads.slaMinutes': {}, 'leads.businessHours': { days: { 1: [9, 18] }, holidays: [], timeZone: 'Africa/Casablanca' }, 'credits.welcome': 1 };
  const champ = () => document.querySelector<HTMLInputElement>('input[id$="duplicateWindowHours"]');
  it('affiché, expliqué et enregistré quand l’API le connaît', async () => {
    donnees['/api/admin/settings'] = { ...CRM, 'leads.duplicateWindowHours': 24 };
    await page(import('@/app/(admin)/parametres/page'));
    await waitFor(() => expect(champ()?.value).toBe('24'), { timeout: 40_000 });
    expect(screen.getByText(/0 : chaque envoi crée une nouvelle demande/)).toBeTruthy();
    fireEvent.change(champ()!, { target: { value: '48' } });
    fireEvent.click([...champ()!.closest('form')!.querySelectorAll('button')].find((b) => /Enregistrer/.test(b.textContent ?? ''))!);
    await waitFor(() => expect(appels.filter((a) => a.method === 'PUT').map((a) => [a.path, a.body])).toEqual([['/api/admin/settings/leads.duplicateWindowHours', { value: 48 }]]), { timeout: 20_000 });
  });
  it('API d’avant : section absente', async () => {
    donnees['/api/admin/settings'] = CRM;
    await page(import('@/app/(admin)/parametres/page'));
    expect(await trouver('Délai de premier contact par rubrique')).toBeTruthy();
    expect(champ()).toBeNull();
  });
});
