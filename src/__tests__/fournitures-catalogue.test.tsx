// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ApiError } from '@/lib/api';
import { allProducts } from '@/components/supply/api';
import { inOrder } from '@/lib/hooks';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur, saisirDate, type Appel } from './aide/ecran';

// Fournitures : le stock n'est plus renvoyé à chaque enregistrement (A02-7) ; tout le catalogue en vente flash (A02-10)
const variante = (stock: number) => ({ id: 'v1', productId: 'p1', sku: 'GANT-M', label: 'Boîte de 100', priceCents: 10_000, compareAtCents: null, stock, active: true, position: 0, tiers: [{ minQty: 10, unitPriceCents: 9_000 }] });
const produit = (id: string, name: string, stock = 5) => ({ id, slug: id, name, brand: null, description: 'Texte', categoryId: null, status: 'active', featured: false, vatRateBp: 2000, updatedAt: '2026-12-01T10:00:00Z', variants: [variante(stock)], images: [] });
let stock = 5;
/** Catalogue mouvant : liste triée par modification, comme l'API. */
let mouvant: ReturnType<typeof produit>[] | null = null;
const appels: Appel[] = [];
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}), usePathname: () => '/' }));
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: vi.fn(async (path: string, init?: { method?: string; body?: unknown; query?: Record<string, unknown> }) => {
    appels.push({ path, method: init?.method ?? 'GET', body: init?.body, query: init?.query });
    if (path === '/api/admin/supply/products') {
      const page = Number(init?.query?.page);
      if (mouvant) {
        const items = mouvant.slice((page - 1) * 50, page * 50);
        // Après la lecture de la première page, le dernier produit est modifié : il passe en tête
        if (page === 1 && appels.length === 1) mouvant = [{ ...mouvant.at(-1)!, updatedAt: '2026-12-23T12:00:00Z' }, ...mouvant.slice(0, -1)];
        return { items };
      }
      // 51 produits : le plus ancien est seul sur la deuxième page
      return { items: page === 1 ? Array.from({ length: 50 }, (_, i) => produit(`p${i + 1}`, `Produit ${i + 1}`)) : page === 2 ? [produit('vieux', 'Produit le plus ancien')] : [] };
    }
    if (path === '/api/admin/supply/products/p1') return produit('p1', 'Produit 1', stock);
    return { items: [], total: 0 };
  }),
}));
const { default: Produits } = await import('@/app/(admin)/supply/produits/page');
const { default: Promotions } = await import('@/app/(admin)/supply/promotions/page');

beforeAll(installerNavigateur);
beforeEach(() => {
  appels.length = 0;
  stock = 5;
  mouvant = null;
});
afterEach(cleanup);
const ecritures = () => appels.filter((a) => a.method === 'PATCH').map((a) => a.body);

describe('variante : seuls les champs modifiés sont envoyés (A02-7)', { timeout: 120_000 }, () => {
  const ouvrir = async () => {
    afficher(<Produits />);
    fireEvent.click(await screen.findByText('Produit 1', {}, { timeout: 40_000 }));
    fireEvent.click(await screen.findByText('Modifier', {}, { timeout: 40_000 }));
    return (await screen.findByText('Variante GANT-M', {}, { timeout: 40_000 })).closest('.ant-modal') as HTMLElement;
  };
  const saisir = (d: HTMLElement, label: RegExp, value: string) => fireEvent.change(within(d).getAllByLabelText(label)[0]!, { target: { value } });
  const enregistrer = (d: HTMLElement) => fireEvent.click(within(d).getByRole('button', { name: /Enregistrer/ }));

  it('changer le prix après une commande concurrente : le stock n’est pas renvoyé', async () => {
    const d = await ouvrir();
    stock = 2; // un client vient d'en commander 3
    await waitFor(() => expect(within(d).getAllByLabelText(/Prix TTC/).length).toBeGreaterThan(0), { timeout: 20_000 });
    saisir(d, /Prix TTC/, '120');
    enregistrer(d);
    await waitFor(() => expect(ecritures()).toEqual([{ priceCents: 12_000, tiers: [{ minQty: 10, unitPriceCents: 9_000 }] }]), { timeout: 20_000 });
  });

  it('changer le stock alors qu’il vient de bouger : refus expliqué, puis accepté en connaissance de cause', async () => {
    const d = await ouvrir();
    stock = 2;
    await waitFor(() => expect(within(d).getAllByLabelText(/^Stock/).length).toBeGreaterThan(0), { timeout: 20_000 });
    saisir(d, /^Stock/, '8');
    enregistrer(d);
    expect(await screen.findByText(/le stock est passé de 5 à 2/, {}, { timeout: 20_000 })).toBeTruthy();
    expect(ecritures()).toEqual([]);
    enregistrer(d);
    await waitFor(() => expect(ecritures()).toEqual([{ stock: 8 }]), { timeout: 20_000 });
  });

  it('stock refusé puis ramené à la valeur d’ouverture : il est bien envoyé (E4)', async () => {
    const d = await ouvrir();
    stock = 2;
    await waitFor(() => expect(within(d).getAllByLabelText(/^Stock/).length).toBeGreaterThan(0), { timeout: 20_000 });
    saisir(d, /^Stock/, '8');
    enregistrer(d);
    await screen.findByText(/le stock est passé de 5 à 2/, {}, { timeout: 20_000 });
    saisir(d, /^Stock/, '5');
    enregistrer(d);
    await waitFor(() => expect(ecritures()).toEqual([{ stock: 5 }]), { timeout: 20_000 });
  });

  it('rien de changé : aucune écriture, et c’est dit', async () => {
    const d = await ouvrir();
    await waitFor(() => expect(within(d).getAllByLabelText(/^Stock/).length).toBeGreaterThan(0), { timeout: 20_000 });
    enregistrer(d);
    expect(await screen.findByText('Aucune modification à enregistrer', {}, { timeout: 20_000 })).toBeTruthy();
    expect(ecritures()).toEqual([]);
  });
});

describe('vente flash (A02-10)', { timeout: 120_000 }, () => {
  it('51 produits : le plus ancien est trouvable', async () => {
    afficher(<Promotions />);
    fireEvent.click(await screen.findByText('Ventes flash', {}, { timeout: 40_000 }));
    fireEvent.click(await screen.findByText('Nouvelle vente flash', {}, { timeout: 40_000 }));
    const d = await screen.findByRole('dialog', {}, { timeout: 40_000 });
    const champ = await within(d).findByLabelText('Produits', {}, { timeout: 40_000 });
    await waitFor(() => expect(appels.filter((a) => a.path === '/api/admin/supply/products').map((a) => a.query?.page)).toEqual([1, 2, 1]), { timeout: 20_000 }); // tête relue à la fin (E6)
    fireEvent.mouseDown(champ);
    fireEvent.change(champ, { target: { value: 'ancien' } });
    expect((await screen.findAllByText('Produit le plus ancien', {}, { timeout: 20_000 })).length).toBeGreaterThan(0);
  });
});

describe('code promo : dates', { timeout: 120_000 }, () => {
  it('05/12 saisi au format français part comme le 5 décembre, pas le 12 mai', async () => {
    afficher(<Promotions />);
    fireEvent.click(await screen.findByText('Nouveau code', {}, { timeout: 40_000 }));
    const champ = (id: string) =>
      waitFor(
        () => {
          const el = document.querySelector<HTMLInputElement>(`.ant-modal input[id$="${id}"]`);
          if (!el) throw new Error('champ pas encore affiché');
          return el;
        },
        { timeout: 40_000 },
      );
    fireEvent.change(await champ('code'), { target: { value: 'NOEL27' } });
    fireEvent.change(await champ('percent'), { target: { value: '10' } });
    await saisirDate(await champ('startsAt'), '05/12/2027 10:00');
    fireEvent.click(within(document.querySelector('.ant-modal') as HTMLElement).getByRole('button', { name: /Enregistrer/ }));
    const envoi = () => appels.find((a) => a.path === '/api/admin/supply/promos' && a.body)?.body as { startsAt: string } | undefined;
    await waitFor(() => expect(envoi()).toBeTruthy(), { timeout: 20_000 });
    const d = new Date(envoi()!.startsAt);
    expect([d.getDate(), d.getMonth() + 1, d.getHours()]).toEqual([5, 12, 10]);
  });
});

describe('lecture du catalogue et enregistrements successifs', () => {
  it('produit modifié pendant la lecture : il n’est pas oublié (E6)', async () => {
    mouvant = Array.from({ length: 60 }, (_, i) => ({ ...produit(`q${i}`, `Produit ${i}`), updatedAt: new Date(Date.parse('2026-12-01T00:00:00Z') - i * 60_000).toISOString() }));
    expect((await allProducts()).map((p) => p.id)).toContain('q59');
  });

  it('panne au milieu : dit ce qui est enregistré ; panne dès le début : l’erreur seule (E4)', async () => {
    const ok = async () => undefined;
    const ko = async () => {
      throw new ApiError(500, 'ERROR', 'Panne momentanée.');
    };
    await expect(inOrder([ok, ko, ok])).rejects.toMatchObject({ code: 'PARTIAL', message: 'Enregistrement partiel : 1 modification(s) sur 3 enregistrée(s), les suivantes non. Panne momentanée.' });
    await expect(inOrder([ko, ok])).rejects.toMatchObject({ code: 'ERROR', message: 'Panne momentanée.' });
  });
});
