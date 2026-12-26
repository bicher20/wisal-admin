// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur } from './aide/ecran';

vi.mock('next/navigation', async () => (await import('./aide/collegue')).fausseNavigation);
// A10-8 : Entrée sur le nom du contact ouvre la fiche, sans lancer le déplacement au clavier de la carte
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: vi.fn(async (path: string) => {
    if (path === '/api/content/dictionary') return { texts: {}, lists: {} };
    if (path === '/api/admin/crm/config/stages') return { items: [{ id: 's', key: 'new', label: 'Nouveau', position: 1, kind: 'open', countsAsContact: false, active: true }] };
    if (path === '/api/admin/crm/leads')
      return { total: 1, items: [{ id: 'l1', reference: 'D-1', rubric: 'immo', type: 'devis', city: 'Fès', stage: 'new', stageLabel: 'Nouveau', stageKind: 'open', assigneeId: null, slaDueAt: '2099-01-01T00:00:00Z', firstContactAt: null, createdAt: '2026-12-01T10:00:00Z', requester: { id: 'u', firstName: 'Lina', lastName: 'K', email: 'l@k.ma', phone: '06' }, guest: null }] };
    return { items: [] };
  }),
}));
const { default: Pipeline } = await import('@/app/(admin)/crm/page');
beforeAll(installerNavigateur);
afterEach(cleanup);

describe('pipeline au clavier', { timeout: 90_000 }, () => {
  it('Entrée sur le lien : laissée au navigateur ; Entrée sur la carte : déplacement', async () => {
    afficher(<Pipeline />);
    const lien = (await screen.findByText('Lina K', {}, { timeout: 40_000 })).closest('a')!;
    // fireEvent rend faux si preventDefault a été appelé : le lien ne s'ouvrirait pas
    expect(fireEvent.keyDown(lien, { key: 'Enter', code: 'Enter' })).toBe(true);
    const carte = lien.closest('[aria-roledescription]')!;
    expect(fireEvent.keyDown(carte, { key: 'Enter', code: 'Enter' })).toBe(false);
  });
});
