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
