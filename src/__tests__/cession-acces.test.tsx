// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur, type Appel } from './aide/ecran';

// A15-3 : l'équipe ferme et rouvre l'accès d'un repreneur au dossier de cession
const demande = (over: object) => ({ id: 'd1', listingId: 'l1', listingTitle: 'Cabinet', status: 'approved', message: null, ndaVersion: '1', ndaAcceptedAt: '2026-12-01T10:00:00Z', createdAt: '2026-12-01T10:00:00Z', buyer: { id: 'b', firstName: 'Lina', lastName: 'K', accountType: 'buyer' }, ...over });
let liste: object[] = [];
/** Statut rendu par l'API (reopenAccess : « prequalified » si le cédant avait fermé l'accès lui-même). */
let reponse = 'declined';
const appels: Appel[] = [];
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}), usePathname: () => '/' }));
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: vi.fn(async (path: string, init?: { body?: unknown }) => {
    appels.push({ path, method: init?.body ? 'POST' : 'GET', body: init?.body });
    if (path === '/api/auth/me') return { id: 'u', kind: 'staff', mfaEnabled: true, staffPermissions: ['can_manage_leads'] };
    if (path === '/api/admin/transfer/access-requests') return { items: liste };
    if (path === '/api/admin/transfer/access-requests/d1') return { id: 'd1', status: reponse };
    return { items: [], total: 0 };
  }),
}));
const { default: Page } = await import('@/app/(admin)/transfer/page');

beforeAll(installerNavigateur);
beforeEach(() => void (appels.length = 0));
afterEach(cleanup);
const envois = () => appels.filter((a) => a.method === 'POST');

describe('accès aux dossiers de cession', { timeout: 60_000 }, () => {
  it.each([
    ['fermer', { status: 'approved', reopenable: false }, 'Fermer l’accès', 'revoke', 'declined', 'Accès fermé : le repreneur est prévenu'],
    ['rouvrir (fermé par l’équipe)', { status: 'declined', reopenable: true }, 'Rouvrir l’accès', 'reopen', 'approved', 'Accès rouvert : le repreneur est prévenu'],
    ['rouvrir (fermé par le cédant)', { status: 'declined', reopenable: true }, 'Rouvrir l’accès', 'reopen', 'prequalified', 'Le cédant a été prévenu : lui seul peut redonner son accord'],
  ])('%s, après confirmation', async (_n, etat, bouton, decision, statut, message) => {
    reponse = statut;
    liste = [demande(etat)];
    afficher(<Page />);
    fireEvent.click(await screen.findByRole('button', { name: bouton }, { timeout: 30_000 }));
    expect(envois()).toHaveLength(0);
    await waitFor(() => expect(screen.getAllByRole('button', { name: bouton })).toHaveLength(2));
    fireEvent.click(screen.getAllByRole('button', { name: bouton }).at(-1)!);
    await waitFor(() => expect(envois()).toEqual([{ path: '/api/admin/transfer/access-requests/d1', method: 'POST', body: { decision } }]));
    expect(await screen.findByText(message)).toBeTruthy();
    if (statut === 'prequalified') expect(screen.queryByText(/Accès rouvert/)).toBeNull();
  });

  it('un refus ne se rouvre pas, et une API qui ne sait pas fermer un accès ne propose rien', async () => {
    liste = [demande({ id: 'd1', status: 'declined', reopenable: false }), demande({ id: 'd2', status: 'approved' })];
    afficher(<Page />);
    expect(await screen.findAllByText('Cabinet', {}, { timeout: 30_000 })).toHaveLength(2);
    expect(screen.queryByText('Fermer l’accès')).toBeNull();
    expect(screen.queryByText('Rouvrir l’accès')).toBeNull();
  });
});
