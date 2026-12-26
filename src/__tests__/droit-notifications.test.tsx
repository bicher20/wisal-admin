// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur } from './aide/ecran';

/** Droits attribuables par l'API (admin.service.ts, PLATFORM_RELATIONS) : tous doivent être proposés à l'écran. */
const ATTRIBUABLES = ['super_admin', 'moderator', 'sales', 'editor', 'notifications_manager', 'staff'];
const membre = { id: 'autre', firstName: 'Sara', lastName: 'K', email: 'autre@wisal.ma', status: 'active', mfaEnabled: true, lastLoginAt: null, relations: ['notifications_manager'], roles: [] };
const envois: unknown[] = [];
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}), usePathname: () => '/equipe' }));
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: vi.fn(async (path: string, init?: { body?: unknown }) => {
    if (init?.body) envois.push(init.body);
    if (path === '/api/auth/me') return { id: 'moi', kind: 'staff', mfaEnabled: true, staffPermissions: ['can_manage_users'] };
    return { items: path === '/api/admin/staff' ? [membre] : [] };
  }),
}));
beforeAll(installerNavigateur);
afterEach(cleanup);

describe('droit « Notifications » d’un membre de l’équipe', { timeout: 120_000 }, () => {
  it('proposé à l’écran, et gardé quand un autre droit est ajouté', async () => {
    const { PLATFORM_RELATIONS } = await import('@/lib/labels');
    expect(Object.keys(PLATFORM_RELATIONS).sort()).toEqual([...ATTRIBUABLES].sort());
    const { default: Page } = await import('@/app/(admin)/equipe/page');
    afficher(<Page />);
    fireEvent.click(await screen.findByText('Droits', { selector: 'a' }, { timeout: 40_000 }));
    expect((await screen.findByRole<HTMLInputElement>('checkbox', { name: /Notifications/ }, { timeout: 20_000 })).checked).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: /Commercial/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(envois).toEqual([{ relations: ['notifications_manager', 'sales'], roleIds: [] }]), { timeout: 20_000 });
  });
});
