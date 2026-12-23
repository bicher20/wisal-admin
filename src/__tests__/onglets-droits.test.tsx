// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur } from './aide/ecran';

// A10-4 : chaque rôle ne voit que les onglets et les boutons que l'API lui accorde
const ROLES = {
  moderateur: ['can_access_admin', 'can_moderate', 'can_manage_content', 'can_manage_wisal_content', 'can_supervise_career', 'can_manage_accounts', 'can_view_audit'],
  commercial: ['can_access_admin', 'can_manage_leads', 'can_manage_catalog', 'can_manage_orders', 'can_supervise_career'],
  redacteur: ['can_access_admin', 'can_edit_content', 'can_manage_catalog', 'can_manage_wisal_content'],
};
let role: keyof typeof ROLES = 'moderateur';
const appels: string[] = [];
const revente = { id: 'r1', slug: 'fauteuil', name: 'Fauteuil', condition: 'used', priceMode: 'shown', price: 1000, sellerType: 'practitioner', sellerName: 'Dr A', status: 'pending_review' };
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, replace() {} }), usePathname: () => '/' }));
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: vi.fn(async (path: string) => {
    appels.push(path);
    if (path === '/api/auth/me') return { id: 'u1', kind: 'staff', mfaEnabled: true, firstName: 'A', lastName: 'B', email: 'a@b.ma', staffPermissions: ROLES[role] };
    if (path === '/api/admin/equip/products') return { items: [revente] };
    return { items: [], total: 0 };
  }),
}));

beforeAll(installerNavigateur);
afterEach(() => {
  cleanup();
  appels.length = 0;
});
const verifierOnglets = async (page: () => Promise<{ default: React.ComponentType }>, r: keyof typeof ROLES, attendus: readonly string[]) => {
  role = r;
  const { default: Page } = await page();
  afficher(<Page />);
  await vi.waitFor(() => expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(attendus), { timeout: 20_000 });
};

describe('onglets selon le rôle (A10-4)', { timeout: 60_000 }, () => {
  it.each([
    ['moderateur', ['Fiches à modérer', 'Fiches (gérer)']],
    ['commercial', ['Demandes de projet', 'Professionnels']],
    ['redacteur', ['Inspirations']],
  ] as const)('Aménagement et travaux : %s', async (r, attendus) => {
    await verifierOnglets(() => import('@/app/(admin)/design-build/page'), r, attendus);
  });

  it.each([
    ['moderateur', ['Offres d’emploi', 'Stages et premiers emplois (Campus)', 'À modérer', 'Candidatures', 'Déblocages de CV', 'Recruteurs']],
    ['commercial', ['Candidatures', 'Déblocages de CV', 'Recruteurs']],
    ['redacteur', ['Événements Campus']],
  ] as const)('Emploi et Campus : %s', async (r, attendus) => {
    await verifierOnglets(() => import('@/app/(admin)/career/page'), r, attendus);
    if (r === 'redacteur') await vi.waitFor(() => expect(appels).toContain('/api/admin/campus/events'), { timeout: 20_000 });
  });

  it.each([
    ['moderateur', ['Annonces', 'Dossiers de cession', 'Data rooms']],
    ['commercial', ['Demandes d’accès aux dossiers', 'Data rooms']],
  ] as const)('Cession : %s', async (r, attendus) => {
    await verifierOnglets(() => import('@/app/(admin)/transfer/page'), r, attendus);
  });

  it('Équipement : un commercial ne voit pas les boutons de vérification, réservés à la modération', async () => {
    role = 'commercial';
    const { default: Page } = await import('@/app/(admin)/equip/produits/page');
    afficher(<Page />);
    expect(await screen.findByText('Décision de la modération')).toBeTruthy();
    expect(screen.queryByText('Vérifier et publier')).toBeNull();
    expect(screen.queryByTestId('new-resale')).toBeNull();
  });
});
