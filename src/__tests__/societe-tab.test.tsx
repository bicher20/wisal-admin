// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from 'antd';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// Paramètres › Société et contact (21/12/2026) : identité (ICE/IF facultatifs), contact, boutons WhatsApp
const puts: { path: string; body: { value: Record<string, unknown> } }[] = [];
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return {
    ...real,
    api: vi.fn(async (path: string, init?: { method?: string; body?: unknown }) => {
      if (init?.method === 'PUT') {
        puts.push({ path, body: init.body as { value: Record<string, unknown> } });
        return {};
      }
      if (path === '/api/admin/settings') return structuredClone(settings); // relu juste avant l'envoi (E15)
      throw new Error(`appel inattendu ${path}`);
    }),
  };
});
const { SocieteTab, linesToList } = await import('@/components/settings/societe-tab');

beforeAll(() => {
  // Zones de texte d'antd (compteur de caractères) : ResizeObserver absent de jsdom
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as never;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
});
afterEach(cleanup);

const bi = (fr: string, ar: string) => ({ fr, ar });
const settings = {
  'company.identity': { name: 'ALL MEDICAL', legalForm: bi('SARL AU', 'ش.م.م'), capitalMad: 100000, rcNumber: '39985', rcCity: bi('Meknès', 'مكناس'), rcCourt: bi('Tribunal de première instance de Meknès', 'المحكمة الابتدائية بمكناس'), address: bi('Rue 13 n° C4, Meknès', 'مكناس'), publicationDirector: bi('M. Mouhsine Chbiki, gérant', 'السيد محسن شبيكي'), ice: '', taxId: '' },
  'contact.public': { phone: '+212 6 61 94 31 27', email: 'contact@wisal.ma', privacyEmail: 'donnees@wisal.ma', hours: bi('7 j/7, 9 h – 19 h', 'طيلة أيام الأسبوع') },
  'whatsapp.widget': { enabled: true, paymentButton: true, number: '+212 6 61 94 31 27', messages: { page: 'Bonjour ({lien})', listing: 'Annonce {titre}', order: 'Commande {reference}', payment: 'Régler {titre}' }, include: ['/'], exclude: ['/connexion'] },
};
const ui = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <App>
        <SocieteTab s={settings} />
      </App>
    </QueryClientProvider>,
  );
const field = async (label: string) => {
  const item = (await screen.findByText(label)).closest('.ant-form-item') as HTMLElement;
  return waitFor(() => {
    const el = item.querySelector('input, textarea') as HTMLInputElement | null;
    if (!el) throw new Error('champ pas encore affiché');
    return el;
  });
};
const submit = (el: HTMLElement) => fireEvent.click(Array.from((el.closest('.ant-card') as HTMLElement).querySelectorAll('button')).find((b) => b.textContent?.replace(/\s/g, '') === 'Enregistrer')!);

describe('Paramètres › Société et contact', () => {
  it('ICE vide par défaut, renseigné puis enregistré avec le reste de l’identité', async () => {
    puts.length = 0;
    ui();
    const ice = await field('ICE (facultatif)');
    expect(ice.value).toBe('');
    expect((await field('Raison sociale')).value).toBe('ALL MEDICAL');
    fireEvent.change(ice, { target: { value: '001234567000089' } });
    submit(ice);
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]!.path).toBe('/api/admin/settings/company.identity');
    expect(puts[0]!.body.value).toMatchObject({ name: 'ALL MEDICAL', rcNumber: '39985', ice: '001234567000089', taxId: '' });
  });

  it('ICE mal formé refusé avant l’envoi', async () => {
    puts.length = 0;
    ui();
    const ice = await field('ICE (facultatif)');
    fireEvent.change(ice, { target: { value: '1234' } });
    submit(ice);
    expect(await screen.findByText('ICE : 15 chiffres, ou vide.')).toBeTruthy();
    expect(puts).toHaveLength(0);
  });

  it('WhatsApp : pages saisies une par ligne, envoyées en liste', async () => {
    puts.length = 0;
    ui();
    const include = await field('Pages où le bouton flottant s’affiche (une adresse par ligne ; « / » = tout le site)');
    fireEvent.change(include, { target: { value: '/immo\n\n /supply \n' } });
    submit(include);
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]!.path).toBe('/api/admin/settings/whatsapp.widget');
    expect(puts[0]!.body.value).toMatchObject({ enabled: true, paymentButton: true, include: ['/immo', '/supply'], exclude: ['/connexion'], messages: { listing: 'Annonce {titre}' } });
    expect(linesToList(' /a \n\n/b')).toEqual(['/a', '/b']);
  });
});
