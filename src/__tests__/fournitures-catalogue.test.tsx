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
/** Recherche `q` connue de l'API (sinon ignorée, comme avant). */
let recherche = false;
/** Commande passée après la relecture du stock : l'API refuse alors d'elle-même si elle connaît `expectedStock`. */
let course: number | null = null;
let connaitStockAttendu = true;
/** Catalogue mouvant : liste triée par modification, comme l'API. */
let corbeille = false;
let promos: Record<string, unknown>[] = [];
let ventes: Record<string, unknown>[] = [];
let mouvant: ReturnType<typeof produit>[] | null = null;
const appels: Appel[] = [];
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}), usePathname: () => '/' }));
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  const api = vi.fn(async (path: string, init?: { method?: string; body?: unknown; query?: Record<string, unknown> }) => {
    appels.push({ path, method: init?.method ?? 'GET', body: init?.body, query: init?.query });
    if (path === '/api/admin/supply/products') {
      const page = Number(init?.query?.page);
      const q = init?.query?.q as string | undefined;
      if (recherche && q !== undefined) return { items: Array.from({ length: 300 }, (_, i) => produit(`q${i}`, `Produit ${i}`)).filter((p) => p.name.endsWith(` ${q}`)) };
      if (mouvant) {
        const items = mouvant.slice((page - 1) * 50, page * 50);
        // Un produit part à la corbeille après la deuxième page, ou le dernier est modifié après la première et passe en tête
        if (page === 2 && appels.length === 2 && corbeille) mouvant = mouvant.slice(1);
        else if (!corbeille && page === 1 && appels.length === 1) mouvant = [{ ...mouvant.at(-1)!, updatedAt: '2026-12-23T12:00:00Z' }, ...mouvant.slice(0, -1)];
        return { items };
      }
      // 51 produits : le plus ancien est seul sur la deuxième page
      return { items: page === 1 ? Array.from({ length: 50 }, (_, i) => produit(`p${i + 1}`, `Produit ${i + 1}`)) : page === 2 ? [produit('vieux', 'Produit le plus ancien')] : [] };
    }
    if (path === '/api/admin/supply/promos' && !init?.body) return { items: structuredClone(promos) };
    if (path === '/api/admin/supply/flash-sales' && !init?.body) return { items: structuredClone(ventes) };
    if (path === '/api/admin/supply/products/p1') return produit('p1', 'Produit 1', stock);
    const autre = /products\/(q\d+)$/.exec(path)?.[1];
    if (autre) return produit(autre, `Produit ${autre.slice(1)}`);
    if (init?.method === 'PATCH' && course !== null && (init.body as { expectedStock?: number }).expectedStock !== undefined) {
      const maintenant = course;
      course = null;
      throw new real.ApiError(409, 'STOCK_CHANGED', 'Rien n’a été enregistré.', { stock: maintenant });
    }
    return { items: [], total: 0 };
  });
  const apiWithNewFields = (path: string, init: { method?: string; body: Record<string, unknown> }, fields: string[]) =>
    api(path, connaitStockAttendu ? init : { ...init, body: Object.fromEntries(Object.entries(init.body).filter(([k]) => !fields.includes(k))) });
  return { ...real, api, apiWithNewFields };
});
const { default: Produits } = await import('@/app/(admin)/supply/produits/page');
const { default: Promotions } = await import('@/app/(admin)/supply/promotions/page');

beforeAll(installerNavigateur);
beforeEach(() => {
  appels.length = 0;
  stock = 5;
  mouvant = null;
  corbeille = false;
  recherche = false;
  course = null;
  connaitStockAttendu = true;
  promos = [];
  ventes = [];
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
    await waitFor(() => expect(ecritures()).toEqual([{ stock: 8, expectedStock: 2 }]), { timeout: 20_000 });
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
    await waitFor(() => expect(ecritures()).toEqual([{ stock: 5, expectedStock: 2 }]), { timeout: 20_000 });
  });

  it('commande passée entre la relecture et l’écriture : l’API refuse, la valeur actuelle est dite, puis gardée comme référence', async () => {
    const d = await ouvrir();
    await waitFor(() => expect(within(d).getAllByLabelText(/^Stock/).length).toBeGreaterThan(0), { timeout: 20_000 });
    course = 3;
    saisir(d, /^Stock/, '8');
    enregistrer(d);
    expect(await screen.findByText(/le stock est passé de 5 à 3/, {}, { timeout: 20_000 })).toBeTruthy();
    stock = 3;
    enregistrer(d);
    await waitFor(() => expect(ecritures()).toEqual([{ stock: 8, expectedStock: 5 }, { stock: 8, expectedStock: 3 }]), { timeout: 20_000 });
  });

  it('API d’avant : le stock part sans expectedStock', async () => {
    connaitStockAttendu = false;
    const d = await ouvrir();
    await waitFor(() => expect(within(d).getAllByLabelText(/^Stock/).length).toBeGreaterThan(0), { timeout: 20_000 });
    saisir(d, /^Stock/, '8');
    enregistrer(d);
    await waitFor(() => expect(ecritures()).toEqual([{ stock: 8 }]), { timeout: 20_000 });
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
    await waitFor(() => expect(appels.filter((a) => a.path === '/api/admin/supply/products').filter((a) => !a.query?.q).map((a) => a.query?.page)).toEqual([1, 2, 1, 2]), { timeout: 20_000 }); // relu une fois : deux listes identiques
    fireEvent.mouseDown(champ);
    fireEvent.change(champ, { target: { value: 'ancien' } });
    expect((await screen.findAllByText('Produit le plus ancien', {}, { timeout: 20_000 })).length).toBeGreaterThan(0);
  });
});

describe('vente flash : recherche de l’API', { timeout: 120_000 }, () => {
  const liste = () => appels.filter((a) => a.path === '/api/admin/supply/products').map((a) => a.query);
  it('API avec recherche : le produit est cherché, le catalogue n’est pas relu, les produits déjà choisis gardent leur nom', async () => {
    recherche = true;
    ventes = [{ id: 'f1', name: 'Soldes', discountPercent: 15, startsAt: '2027-01-01T09:00:00.000Z', endsAt: '2027-01-08T09:00:00.000Z', active: true, productIds: ['q7'] }];
    afficher(<Promotions />);
    fireEvent.click(await screen.findByText('Ventes flash', {}, { timeout: 40_000 }));
    fireEvent.click(await screen.findByText('Modifier', {}, { timeout: 40_000 }));
    const d = await screen.findByRole('dialog', {}, { timeout: 40_000 });
    expect((await within(d).findAllByText('Produit 7', {}, { timeout: 40_000 })).length).toBeGreaterThan(0);
    const champ = within(d).getByLabelText('Produits');
    fireEvent.mouseDown(champ);
    fireEvent.change(champ, { target: { value: '299' } });
    fireEvent.click((await screen.findAllByText('Produit 299', {}, { timeout: 20_000 })).at(-1)!);
    expect(liste().every((q) => q?.page === undefined || q.page === 1)).toBe(true);
    fireEvent.click(within(d).getByRole('button', { name: /Enregistrer/ }));
    await waitFor(() => expect((appels.find((a) => a.method === 'PUT')?.body as { productIds: string[] } | undefined)?.productIds).toEqual(['q299', 'q7']), { timeout: 20_000 });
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

  it('produit mis à la corbeille pendant la lecture : aucun autre n’est oublié', async () => {
    corbeille = true;
    mouvant = Array.from({ length: 120 }, (_, i) => produit(`q${i}`, `Produit ${i}`));
    expect((await allProducts()).map((p) => p.id)).toContain('q100');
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

describe('codes promo et ventes flash : seuls les champs changés l’emportent', { timeout: 120_000 }, () => {
  const promo = () => ({ id: 'c1', code: 'NOEL', kind: 'percent', value: 10, minSubtotalCents: 0, maxUses: null, usedCount: 3, oncePerCustomer: true, startsAt: '2027-01-01T09:00:00.000Z', expiresAt: null, active: true });
  const vente = () => ({ id: 'f1', name: 'Soldes', discountPercent: 15, startsAt: '2027-01-01T09:00:00.000Z', endsAt: '2027-01-08T09:00:00.000Z', active: true, productIds: ['p1'] });
  const sans = (o: object, ...cles: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !cles.includes(k)));
  const put = () => appels.filter((a) => a.method === 'PUT').map((a) => a.body);
  const ouvrir = async (onglet: string | null, champ: string) => {
    afficher(<Promotions />);
    if (onglet) fireEvent.click(await screen.findByText(onglet, {}, { timeout: 40_000 }));
    fireEvent.click(await screen.findByText('Modifier', {}, { timeout: 40_000 }));
    return waitFor(
      () => {
        const el = document.querySelector<HTMLInputElement>(`.ant-modal input[id$="${champ}"]`);
        if (!el?.value) throw new Error('champ pas encore affiché');
        return el;
      },
      { timeout: 40_000 },
    );
  };
  const enregistrer = () => fireEvent.click(within(document.querySelector('.ant-modal') as HTMLElement).getByRole('button', { name: /Enregistrer/ }));

  it('code : la fin posée par un collègue reste, seule la remise change', async () => {
    promos = [promo()];
    const el = await ouvrir(null, 'percent');
    promos[0]!.expiresAt = '2027-02-01T09:00:00.000Z';
    fireEvent.change(el, { target: { value: '20' } });
    enregistrer();
    const reste = sans(promo(), 'id', 'usedCount');
    await waitFor(() => expect(put()).toEqual([{ ...reste, value: 20, expiresAt: '2027-02-01T09:00:00.000Z' }]), { timeout: 20_000 });
  });

  it('code : même remise changée des deux côtés, refus qui la nomme', async () => {
    promos = [promo()];
    const el = await ouvrir(null, 'percent');
    promos[0]!.value = 30;
    fireEvent.change(el, { target: { value: '20' } });
    enregistrer();
    expect(await screen.findByText(/a modifié « Remise »/, {}, { timeout: 20_000 })).toBeTruthy();
    expect(put()).toEqual([]);
  });

  it('vente flash : les produits ajoutés par un collègue restent, seul le nom change ; dates inchangées', async () => {
    ventes = [vente()];
    const el = await ouvrir('Ventes flash', 'name');
    ventes[0]!.productIds = ['p1', 'p2'];
    fireEvent.change(el, { target: { value: 'Soldes d’hiver' } });
    enregistrer();
    const reste = sans(vente(), 'id');
    await waitFor(() => expect(put()).toEqual([{ ...reste, name: 'Soldes d’hiver', productIds: ['p1', 'p2'] }]), { timeout: 20_000 });
  });

  it('vente flash : mêmes produits rendus dans un autre ordre, aucun faux conflit (E11)', async () => {
    ventes = [{ ...vente(), productIds: ['p1', 'p2'] }];
    const el = await ouvrir('Ventes flash', 'name');
    ventes[0]!.productIds = ['p2', 'p1'];
    enregistrer();
    expect(await screen.findByText('Aucune modification à enregistrer', {}, { timeout: 20_000 })).toBeTruthy();
    expect(el).toBeTruthy();
    expect(put()).toEqual([]);
  });

  it('vente flash : produit retiré ici, ordre différent là-bas : enregistré sans faux conflit (E11)', async () => {
    ventes = [{ ...vente(), productIds: ['p1', 'p2'] }];
    await ouvrir('Ventes flash', 'name');
    ventes[0]!.productIds = ['p2', 'p1'];
    const retirer = await waitFor(
      () => {
        const b = document.querySelector('.ant-modal .ant-select-selection-item-remove');
        if (!b) throw new Error('produits pas encore affichés');
        return b;
      },
      { timeout: 40_000 },
    );
    fireEvent.click(retirer);
    enregistrer();
    await waitFor(() => expect((put()[0] as { productIds: string[] } | undefined)?.productIds).toEqual(['p2']), { timeout: 20_000 });
  });

  it.each([
    ['code promo', null, 'percent', '20'],
    ['vente flash', 'Ventes flash', 'discountPercent', '20'],
  ])('%s : après un conflit puis « Annuler », la liste est relue (E12)', async (_n, onglet, id, valeur) => {
    promos = [promo()];
    ventes = [vente()];
    const el = await ouvrir(onglet, id);
    promos[0]!.value = 30;
    ventes[0]!.discountPercent = 30;
    fireEvent.change(el, { target: { value: valeur } });
    enregistrer();
    await screen.findByText(/a modifié « Remise »/, {}, { timeout: 20_000 });
    expect(screen.queryByText('30 %')).toBeNull();
    fireEvent.click(within(document.querySelector('.ant-modal') as HTMLElement).getByRole('button', { name: /Annuler/ }));
    expect(await screen.findByText('30 %', {}, { timeout: 20_000 })).toBeTruthy();
  });

  it('rien de changé : aucune écriture', async () => {
    ventes = [vente()];
    await ouvrir('Ventes flash', 'name');
    enregistrer();
    expect(await screen.findByText('Aucune modification à enregistrer', {}, { timeout: 20_000 })).toBeTruthy();
    expect(put()).toEqual([]);
  });
});
