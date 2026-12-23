// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur, type Appel } from './aide/ecran';

// A10-5 : au départ d'un membre, son compte se désactive depuis Équipe et Utilisateurs ; jamais le sien
const membre = (id: string, firstName: string) => ({ id, firstName, lastName: 'K', email: `${id}@wisal.ma`, phone: null, kind: 'staff', accountType: 'candidate', status: 'active', mfaEnabled: false, lastLoginAt: null, relations: ['sales'], roles: [], createdAt: '2026-01-01T10:00:00Z' });
const appels: Appel[] = [];
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}), usePathname: () => '/' }));
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: vi.fn(async (path: string, init?: { body?: unknown }) => {
    if (init?.body) appels.push({ path, method: 'POST', body: init.body });
    if (path === '/api/auth/me') return { id: 'moi', kind: 'staff', mfaEnabled: true, staffPermissions: ['can_manage_users'] };
    if (path === '/api/admin/staff' || path === '/api/admin/users') return { items: [membre('moi', 'Moi'), membre('autre', 'Sara')] };
    if (path === '/api/admin/crm/config/stages') return { items: [{ id: 's1', key: 'new', label: 'Nouveau', position: 1, kind: 'open', countsAsContact: false, active: true, isSystem: true }, { id: 's2', key: 'quote', label: 'Devis', position: 2, kind: 'open', countsAsContact: false, active: true, isSystem: false }] };
    return { items: [], total: 0 };
  }),
}));
beforeAll(installerNavigateur);
beforeEach(() => void (appels.length = 0));
afterEach(cleanup);

describe('départ d’un membre de l’équipe (A10-5)', { timeout: 120_000 }, () => {
  it.each([
    ['Équipe', () => import('@/app/(admin)/equipe/page')],
    ['Utilisateurs', () => import('@/app/(admin)/utilisateurs/page')],
  ])('%s : désactivation proposée pour un autre membre, pas pour soi', async (_n, page) => {
    const { default: Page } = await page();
    afficher(<Page />);
    const lien = await screen.findByText('Désactiver', {}, { timeout: 40_000 });
    const ligne = lien.closest('tr')!;
    expect(within(ligne).getByText('Sara K')).toBeTruthy();
    fireEvent.click(lien);
    expect((await screen.findByText('les voir et les réattribuer')).getAttribute('href')).toBe('/crm/liste?assignee=autre');
    fireEvent.change(screen.getByPlaceholderText(/Motif/), { target: { value: 'Départ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Désactiver' }));
    await waitFor(() => expect(appels).toEqual([{ path: '/api/admin/users/autre/status', method: 'POST', body: { status: 'disabled', reason: 'Départ' } }]), { timeout: 20_000 });
  });
});

describe('étapes du pipeline (A10-1)', { timeout: 120_000 }, () => {
  it.each([
    [0, true],
    [1, false],
  ])('étape %i : interrupteur « Active » grisé = %s', async (i, grise) => {
    const { default: Page } = await import('@/app/(admin)/crm/configuration/page');
    afficher(<Page />);
    fireEvent.click((await screen.findAllByText('Modifier', {}, { timeout: 40_000 }))[i]!);
    await waitFor(() => expect(screen.getAllByRole('switch')).toHaveLength(2), { timeout: 40_000 });
    expect((screen.getAllByRole('switch')[1] as HTMLButtonElement).disabled).toBe(grise);
  });
});
