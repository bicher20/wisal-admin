// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur, type Appel } from './aide/ecran';

/**
 * Libellés, deuxième contrôle, point 4 : une liste absente du formulaire ne part pas (elle effacerait les options du site), et
 * c'est dit. L'écran remplit toujours le formulaire avant l'envoi : le cas est provoqué ici en neutralisant ce remplissage.
 */
const appels: Appel[] = [];
const liste = { key: 'liste.villes', kind: 'list', mode: 'labels', label: 'Villes', groupLabel: 'Listes', value: { items: [{ value: 'fes', label: { fr: 'Fès' } }] }, default: { items: [{ value: 'fes', label: { fr: 'Fès' } }] }, modified: false, version: 1 };
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace() {} }), usePathname: () => '/' }));
vi.mock('@/components/kept-form', () => ({ useKeptForm: () => ({ notice: () => null, save: (p: Promise<unknown>) => p, replacing: (f: () => unknown) => f(), edit: () => () => null, replace() {}, unsaved: [] }) }));
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: vi.fn(async (path: string, init?: { method?: string; body?: unknown }) => {
    if (init?.method || init?.body) appels.push({ path, method: init.method ?? 'POST', body: init.body });
    if (path === '/api/admin/dictionary/entries') return { items: [liste] };
    if (path.startsWith('/api/admin/dictionary/entries/')) return liste;
    return { items: [], total: 0 };
  }),
}));
beforeAll(installerNavigateur);
afterEach(cleanup);

describe('Libellés : liste absente du formulaire', { timeout: 120_000 }, () => {
  it('rien ne part, et c’est dit', async () => {
    const { default: Page } = await import('@/app/(admin)/cms/libelles/page');
    afficher(<Page />);
    fireEvent.click(await screen.findByText('Modifier', {}, { timeout: 40_000 }));
    await screen.findByText('Texte par défaut', {}, { timeout: 40_000 });
    await vi.waitFor(() => expect(document.querySelector('.ant-drawer-body form')).toBeTruthy(), { timeout: 40_000 });
    fireEvent.click([...document.querySelectorAll('.ant-drawer-footer button')].find((b) => /Enregistrer/.test(b.textContent ?? ''))!);
    expect(await screen.findByText(/la liste n’est pas affichée/, {}, { timeout: 20_000 })).toBeTruthy();
    expect(appels).toEqual([]);
  });
});
