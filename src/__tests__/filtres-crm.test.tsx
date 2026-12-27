// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { useSyncExternalStore } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur } from './aide/ecran';
import { page } from './aide/collegue';

/** Filtres du CRM : dans l'adresse, retrouvés au retour ; vues gardées sur le poste ; pipeline lisible. */
const adresse = vi.hoisted(() => ({ url: '/crm/liste', suivre: new Set<() => void>() }));
const aller = (u: string) => {
  adresse.url = u;
  adresse.suivre.forEach((f) => f());
};
vi.mock('next/navigation', () => {
  const useUrl = () => useSyncExternalStore((f) => (adresse.suivre.add(f), () => adresse.suivre.delete(f)), () => adresse.url);
  return { useSearchParams: () => new URLSearchParams(useUrl().split('?')[1] ?? ''), usePathname: () => useUrl().split('?')[0], useRouter: () => ({ replace: aller, push: aller }), useParams: () => ({}) };
});
const questions: Record<string, unknown>[] = [];
let demandes: Record<string, unknown>[] = [];
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: vi.fn(async (path: string, init?: { query?: Record<string, unknown> }) => {
    if (path === '/api/auth/me') return { id: 'moi', kind: 'staff', mfaEnabled: true, staffPermissions: ['can_manage_leads'] };
    if (path === '/api/content/dictionary') return { texts: {}, lists: {} };
    if (path === '/api/admin/crm/config/stages') return { items: [{ id: 's', key: 'new', label: 'Nouveau', position: 1, kind: 'open', countsAsContact: false, active: true }] };
    if (path === '/api/admin/crm/leads') {
      questions.push(Object.fromEntries(Object.entries(init?.query ?? {}).filter(([, v]) => v !== undefined)));
      return { items: demandes, total: 45 };
    }
    return { items: [] };
  }),
}));
const { filtersToQuery, lastList, parseFilters } = await import('@/lib/lead-filters');
const { deadline, whatsappNumber } = await import('@/components/crm/lead-contact');
const T = { timeout: 40_000 };
const il = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
const demande = (over: Record<string, unknown> = {}) => ({ id: 'l1', reference: 'D-1', rubric: 'immo', type: 'devis', city: 'Fès', stage: 'new', stageLabel: 'Nouveau', stageKind: 'open', assigneeId: null, slaDueAt: il(-5), firstContactAt: null, closedAt: null, followUpAt: null, followUpNote: null, priority: 0, createdAt: il(-9), requester: { id: 'u', firstName: 'Lina', lastName: 'K', email: 'l@k.ma', phone: '06' }, guest: null, ...over });
beforeAll(installerNavigateur);
beforeEach(() => {
  questions.length = 0;
  demandes = [demande()];
  adresse.url = '/crm/liste';
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(cleanup);
const liste = async () => {
  afficher(await page(import('@/app/(admin)/crm/liste/page')));
  await screen.findByText('Lina K', {}, T);
};
const bouton = (nom: string) => screen.getByRole('button', { name: new RegExp(nom) });

describe('adresse', () => {
  it('ne garde que des filtres connus, dans un ordre fixe', () => {
    expect(parseFilters(new URLSearchParams('priority=1&q=Lina&stage=<x>&followUp=due'))).toEqual({ followUp: 'due', priority: '1' });
    expect(filtersToQuery({ priority: '1', rubric: 'immo' })).toBe(filtersToQuery({ rubric: 'immo', priority: '1' }));
  });
  it('échéance : le rappel ou la première réponse, le plus proche', () => {
    const l = { slaDueAt: il(5), firstContactAt: null, closedAt: null, followUpAt: il(2) };
    expect(deadline(l)).toMatchObject({ kind: 'followUp', late: false });
    expect(deadline({ ...l, slaDueAt: il(-1) })).toMatchObject({ kind: 'firstContact', late: true });
    expect(deadline({ ...l, closedAt: il(-1) })).toBeNull();
  });
  it('numéro WhatsApp : 212 ajouté à un numéro marocain, rien pour un numéro illisible', () => {
    expect(['06 12 34 56 78', '+212 612-345678', '00212612345678', '06', null].map(whatsappNumber)).toEqual(['212612345678', '212612345678', '212612345678', null, null]);
  });
});

describe('liste', { timeout: 120_000 }, () => {
  it.each([
    ['Rappel dû', 'followUp=due', { followUp: 'due' }],
    ['Prioritaires', 'priority=1', { priority: '1' }],
    ['Sans réponse', 'overdue=1', { overdue: 'true' }],
    ['À moi', 'assignee=me', { assignee: 'me' }],
  ])('« %s » : dans l’adresse et envoyé à l’API ; un second clic l’enlève', async (nom, query, envoye) => {
    await liste();
    fireEvent.click(bouton(nom));
    await waitFor(() => expect(questions.at(-1)).toMatchObject(envoye), T);
    expect(adresse.url).toBe(`/crm/liste?${query}`);
    expect(bouton(nom).getAttribute('aria-pressed')).toBe('true');
    expect(lastList()).toBe(`/crm/liste?${query}`);
    fireEvent.click(bouton(nom));
    expect(adresse.url).toBe('/crm/liste');
  });
  it('adresse d’un retour ou d’un lien : filtres et page repris', async () => {
    adresse.url = '/crm/liste?assignee=none&page=2';
    await liste();
    expect(questions).toEqual([{ assignee: 'none', limit: 20, offset: 20 }]);
  });
  it('recherche par nom : envoyée à l’API, jamais dans l’adresse', async () => {
    await liste();
    const c = screen.getByLabelText('Rechercher une demande');
    fireEvent.change(c, { target: { value: 'Lina' } });
    fireEvent.keyDown(c, { key: 'Enter', code: 'Enter', keyCode: 13 });
    await waitFor(() => expect(questions.at(-1)).toMatchObject({ q: 'Lina' }), T);
    expect(adresse.url).toBe('/crm/liste');
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('Lina');
  });
  it('vue gardée sur le poste, puis reprise', async () => {
    adresse.url = '/crm/liste?followUp=due';
    await liste();
    fireEvent.click(await screen.findByText('Garder cette vue', {}, T));
    fireEvent.change(await screen.findByLabelText('Nom de la vue', {}, T), { target: { value: 'Mes rappels' } });
    fireEvent.click(screen.getByText('Garder'));
    await waitFor(() => expect(JSON.parse(localStorage.getItem('wisal-admin:crm-vues:moi')!)).toEqual([{ name: 'Mes rappels', query: 'followUp=due' }]), T);
    act(() => aller('/crm/liste'));
    fireEvent.mouseDown(screen.getByLabelText('Vues enregistrées'));
    fireEvent.click(await waitFor(() => [...document.querySelectorAll('.ant-select-item-option')].find((x) => x.textContent === 'Mes rappels') ?? Promise.reject(new Error('pas ouvert')), T));
    expect(adresse.url).toBe('/crm/liste?followUp=due');
  });
  it('API d’avant : dit que le filtre n’est pas appliqué', async () => {
    const vieille: Record<string, unknown> = demande();
    delete vieille.followUpAt;
    demandes = [vieille];
    adresse.url = '/crm/liste?followUp=due';
    await liste();
    expect(await screen.findByText('Filtre non appliqué', {}, T)).toBeTruthy();
  });
});

describe('pipeline', { timeout: 120_000 }, () => {
  it('retard compté une fois en tête de colonne, prioritaires et rappels échus d’abord', async () => {
    demandes = [demande({ id: 'a', requester: { id: 'a', firstName: 'Ali', lastName: 'A' } }), demande({ id: 'b', requester: { id: 'b', firstName: 'Badr', lastName: 'B' } }), demande({ id: 'c', firstContactAt: il(-3), followUpAt: il(-1), requester: { id: 'c', firstName: 'Chama', lastName: 'C' } }), demande({ id: 'd', firstContactAt: il(-3), priority: 1, requester: { id: 'd', firstName: 'Driss', lastName: 'D' } })];
    adresse.url = '/crm';
    afficher(await page(import('@/app/(admin)/crm/page')));
    await screen.findByText('Ali A', {}, T);
    expect(screen.getAllByText(/en retard$/i).map((x) => x.textContent)).toEqual(['3 en retard']);
    expect([...document.querySelectorAll('.crm-card a')].map((x) => x.textContent)).toEqual(['Driss D', 'Chama C', 'Ali A', 'Badr B']);
  });
  it('filtres de l’adresse appliqués, et repris par « Voir en liste »', async () => {
    adresse.url = '/crm?rubric=immo&priority=1';
    afficher(await page(import('@/app/(admin)/crm/page')));
    await screen.findByText('Lina K', {}, T);
    expect(questions[0]).toMatchObject({ rubric: 'immo', priority: '1' });
    expect(screen.getByText('Voir en liste').getAttribute('href')).toBe('/crm/liste?rubric=immo&priority=1');
  });
});
