// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur, type Appel } from './aide/ecran';

// Commandes de fournitures : remise en stock, commande remboursée (A02-6) ; crédits repris d'un pack remboursé (A02-8)
let commande: Record<string, unknown>;
let remboursement: unknown;
let droits: string[];
const appels: Appel[] = [];
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}), usePathname: () => '/' }));
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: vi.fn(async (path: string, init?: { body?: unknown }) => {
    appels.push({ path, method: init?.body ? 'POST' : 'GET', body: init?.body });
    if (path === '/api/auth/me') return { id: 'u', kind: 'staff', mfaEnabled: true, staffPermissions: droits };
    if (path === '/api/admin/supply/orders') return { items: [{ ...commande, id: 'c1', firstName: 'Lina', lastName: 'K', city: 'Fès' }], total: 1 };
    if (path === '/api/admin/supply/orders/S-AAAAAAAAAA/restock') return (commande = { ...commande, canRestock: false, stockReleased: true });
    if (path === '/api/admin/supply/orders/S-AAAAAAAAAA') return commande;
    if (path === '/api/admin/payments') return { items: [{ id: 'pay1', reference: 'REF1', payableType: 'credit_pack', payableId: 'x', amountCents: 10000, status: 'paid', callbackCount: 1, createdAt: '2026-12-01T10:00:00Z' }], total: 1, amountCents: 10000 };
    if (path.endsWith('/refund')) return remboursement;
    return { items: [], total: 0 };
  }),
}));
const { default: Commandes } = await import('@/app/(admin)/supply/commandes/page');
const { default: Paiements } = await import('@/app/(admin)/paiements/page');

const base = {
  code: 'S-AAAAAAAAAA', status: 'delivered', paymentMethod: 'cmi', paymentState: 'refunded', createdAt: '2026-12-01T10:00:00Z', totalCents: 10000, subtotalCents: 10000, discountCents: 0, shippingCents: 0, promoCode: null, cancelReason: null, note: null,
  contact: { firstName: 'Lina', lastName: 'K', email: 'l@k.ma', phone: '0600000000' }, shipping: { address: 'Rue', city: 'Fès', postalCode: null, trackingNumber: null }, items: [], history: [{ status: 'refunded', note: null, at: '2026-12-02T10:00:00Z' }],
};
beforeAll(installerNavigateur);
beforeEach(() => {
  appels.length = 0;
  droits = ['can_manage_orders', 'can_manage_payments'];
});
afterEach(cleanup);
const envois = () => appels.filter((a) => a.method === 'POST');
const ouvrir = async () => {
  afficher(<Commandes />);
  fireEvent.click(await screen.findByText('S-AAAAAAAAAA', {}, { timeout: 30_000 }));
};

describe('commandes', { timeout: 90_000 }, () => {
  it('retour contrôlé : « Remettre en stock » après confirmation, puis le bouton disparaît', async () => {
    commande = { ...base, canRestock: true, stockReleased: false };
    await ouvrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Remettre en stock' }, { timeout: 30_000 }));
    expect(envois()).toHaveLength(0);
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Remettre en stock' })).toHaveLength(2));
    fireEvent.click(screen.getAllByRole('button', { name: 'Remettre en stock' }).at(-1)!);
    await waitFor(() => expect(envois()).toEqual([{ path: '/api/admin/supply/orders/S-AAAAAAAAAA/restock', method: 'POST', body: {} }]));
    expect((await screen.findAllByText('Articles remis en stock', {}, { timeout: 20_000 })).length).toBeGreaterThan(0);
  });

  it('commande remboursée avant expédition : ni « Confirmer » ni « Expédier »', async () => {
    commande = { ...base, status: 'confirmed' };
    await ouvrir();
    expect(await screen.findByText('Annuler la commande', {}, { timeout: 30_000 })).toBeTruthy();
    expect(screen.queryByText('Marquer expédiée')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remettre en stock' })).toBeNull();
  });

  it('commande payée puis annulée : « Remboursement en cours », dans la liste et sur la fiche', async () => {
    commande = { ...base, status: 'cancelled', paymentState: 'paid' };
    await ouvrir();
    await waitFor(() => expect(screen.getAllByText('Remboursement en cours')).toHaveLength(3), { timeout: 30_000 });
    expect(screen.queryByText('Payée')).toBeNull();
  });
});

describe('remboursement d’un pack de crédits', { timeout: 90_000 }, () => {
  const rembourser = async () => {
    afficher(<Paiements />);
    fireEvent.click(await screen.findByText('REF1', {}, { timeout: 30_000 }));
    fireEvent.change(await screen.findByPlaceholderText(/date et référence du remboursement/, {}, { timeout: 30_000 }), { target: { value: 'CMI 123, 23/12' } });
    fireEvent.click(screen.getByText('Marquer comme remboursé'));
    fireEvent.click(await screen.findByText('Constater'));
  };
  it('dit combien de crédits sont repris et combien étaient déjà dépensés', async () => {
    remboursement = { refundDetails: { creditsTaken: 30, creditsMissing: 20 } };
    await rembourser();
    expect(await screen.findByText('30 crédits repris au client. 20 crédits déjà dépensés : non repris.', {}, { timeout: 20_000 })).toBeTruthy();
  });
  it('API sans ce détail : simple confirmation', async () => {
    remboursement = { id: 'pay1' };
    await rembourser();
    expect(await screen.findByText('Remboursement enregistré', {}, { timeout: 20_000 })).toBeTruthy();
  });
  it('bouton absent sans le droit de rembourser', async () => {
    droits = ['can_manage_orders'];
    afficher(<Paiements />);
    fireEvent.click(await screen.findByText('REF1', {}, { timeout: 30_000 }));
    expect(await screen.findByText(/Journal de la banque/, {}, { timeout: 30_000 })).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Marquer comme remboursé')).toBeNull());
  });
});
