// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Lead, Stage } from '@/lib/types';
import { afficher, installerNavigateur } from './aide/ecran';
import { page } from './aide/collegue';

/** Contre-recette du 27/12/2026 : rôle sans droit sur les notifications, écran gris sans fin et plus de 300 appels en 10 secondes. */
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => '/', useRouter: () => ({ replace() {}, push() {} }), useParams: () => ({}) }));
const lus: string[] = [];
vi.mock('@/lib/api', async (orig) => {
  const vrai = await orig<typeof import('@/lib/api')>();
  return {
    ...vrai,
    api: vi.fn(async (path: string) => {
      lus.push(path);
      if (path === '/api/auth/me') return { id: 'moi', kind: 'staff', mfaEnabled: true, staffPermissions: ['can_manage_leads'] };
      if (path === '/api/content/dictionary') return { texts: {}, lists: {} };
      if (path === '/api/admin/overview') return { toReview: { listings: 0, reports: 0, practitioners: 0, organizations: 0, resales: 0, accessRequests: 0 }, leads: { overdue: 0, today: 7, last7Days: 9, open: 3 }, users: {}, listings: {} };
      throw new vrai.ApiError(403, 'FORBIDDEN', 'Accès refusé.');
    }),
  };
});
beforeAll(installerNavigateur);
afterEach(cleanup);

describe('tableau de bord d’un rôle limité', () => {
  it('s’affiche, et le refus n’est pas redemandé sans fin', async () => {
    afficher(await page(import('@/app/(admin)/page')));
    expect(await screen.findByText('Demandes aujourd’hui', {}, { timeout: 20_000 })).toBeTruthy();
    await new Promise((r) => setTimeout(r, 1500));
    expect(screen.getByText('Demandes aujourd’hui')).toBeTruthy();
    expect(lus.filter((p) => p === '/api/admin/team-notifications/settings')).toHaveLength(1);
  });

  it('étape qui vaut un premier contact : l’effet sur le rappel promis est dit, sauf si l’appel est déjà noté', async () => {
    const { contactNotice } = await import('@/components/crm/stage-change-modal');
    const etape = (over: Partial<Stage>) => ({ id: 's', key: 'offer', label: 'Devis', position: 5, kind: 'open', countsAsContact: true, active: true, ...over }) as Stage;
    const demande = (firstContactAt: string | null) => ({ firstContactAt, closedAt: null }) as Lead;
    expect(contactNotice(demande(null), etape({}))).toContain('rappel promis');
    expect(contactNotice(demande('2026-12-27T10:00:00Z'), etape({}))).toBeUndefined();
    expect(contactNotice(demande(null), etape({ countsAsContact: false }))).toBeUndefined();
    expect(contactNotice(demande(null), etape({ key: 'contacted' }))).toBeUndefined();
  });
});
