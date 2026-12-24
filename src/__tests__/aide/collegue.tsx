import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect } from 'vitest';
import type { Appel } from './ecran';

/**
 * Banc « un collègue a changé la fiche depuis l'ouverture » (E15) : API simulée dont le test change les données à la main,
 * comme le ferait un collègue. Les réglages enregistrés y sont gardés.
 */
export type Doc = Record<string, unknown>;
export const REGLAGES = '/api/admin/settings';
export const etat = {
  donnees: {} as Record<string, unknown>,
  appels: [] as Appel[],
  adresse: '',
  /** API d'avant : ne connaît pas les champs nouveaux, ses schémas stricts les refusent. */
  ancienne: false,
  /** Compte connecté. */
  moi: 'u',
  droits: null as string[] | null,
  /** Lectures d'une adresse depuis le début du test. */
  lues: [] as string[],
  lectures: (path: string): number => etat.lues.filter((x) => x === path).length,
  refus: null as ((path: string, body: unknown) => Error | null) | null,
};
const DROITS = ['can_manage_settings', 'can_manage_users', 'can_erase_accounts', 'can_moderate', 'can_manage_content', 'can_edit_content', 'can_view_stats', 'can_manage_catalog', 'can_manage_notifications', 'can_manage_accounts', 'can_manage_leads', 'can_manage_orders'];

export function fausseApi(real: typeof import('@/lib/api')) {
  const api = async (path: string, init?: { method?: string; body?: unknown }) => {
    if (init?.method || init?.body) {
      etat.appels.push({ path, method: init.method ?? 'POST', body: init.body === undefined ? undefined : JSON.parse(JSON.stringify(init.body)) });
      const non = etat.refus?.(path, init.body);
      if (non) throw non;
      if (path.startsWith(`${REGLAGES}/`)) (etat.donnees[REGLAGES] as Doc)[path.slice(REGLAGES.length + 1)] = structuredClone((init.body as { value: unknown }).value);
      return {};
    }
    etat.lues.push(path);
    if (path === '/api/auth/me') return { id: etat.moi, kind: 'staff', mfaEnabled: true, staffPermissions: etat.droits ?? DROITS };
    if (path === '/api/content/dictionary') return { texts: {}, lists: {} };
    if (path === '/api/lab/meta') return { workCategories: {}, workTypes: {}, materials: {} };
    if (path === '/api/admin/stockage/usage') return { measuredAt: '2026-12-20T08:00:00Z', totals: { public: 1, private: 1, quarantine: 0 }, folders: [], documents: { count: 0, originalBytes: 0, storedBytes: 0, sharedFiles: 0 } };
    const donnee = etat.donnees[path] ?? { items: [], total: 0 };
    if (donnee instanceof Error) throw donnee;
    return structuredClone(donnee);
  };
  const apiWithNewFields = (path: string, init: { method?: string; body: Doc }, fields: string[]) =>
    api(path, { ...init, method: init.method ?? 'POST', body: etat.ancienne ? Object.fromEntries(Object.entries(init.body).filter(([k]) => !fields.includes(k))) : init.body });
  const apiWithVersion = (path: string, init: { method?: string; body: Doc }, version: Doc) => {
    const connus = Object.fromEntries(Object.entries(version).filter(([, v]) => v !== undefined));
    return apiWithNewFields(path, { ...init, body: { ...init.body, ...connus } }, Object.keys(connus));
  };
  return { ...real, api, apiWithNewFields, apiWithVersion };
}
export const fausseNavigation = { useSearchParams: () => new URLSearchParams(etat.adresse), useRouter: () => ({ replace() {}, push() {} }), usePathname: () => '/', useParams: () => ({}) };

export const page = async (mod: Promise<{ default: React.ComponentType }>): Promise<ReactNode> => {
  const { default: P } = await mod;
  return <P />;
};
export const composant = async <P extends object>(mod: Promise<Record<string, unknown>>, nom: string, props: P): Promise<ReactNode> => {
  const C = (await mod)[nom] as React.ComponentType<P>;
  return <C {...props} />;
};
export const cliquer = async (texte: string, i = 0) => fireEvent.click((await screen.findAllByText(texte, {}, { timeout: 40_000 }))[i]!);
export const champ = (id: string) => {
  const tous = [...document.querySelectorAll<HTMLInputElement>('form input[id], form textarea[id]')];
  const el = tous.find((e) => e.id === id) ?? tous.find((e) => e.id.endsWith(`_${id}`));
  if (!el) throw new Error(`champ « ${id} » pas encore affiché`);
  return el;
};
export const pret = (id: string) => waitFor(() => expect(champ(id).value).not.toBe(''), { timeout: 40_000 });
export const saisir = (id: string, value: string) => fireEvent.change(champ(id), { target: { value } });
/** Choix d'une option dans une liste déroulante, à la souris. */
export async function choisir(id: string, libelle: string) {
  const liste = champ(id).closest('.ant-select')!;
  fireEvent.mouseDown(liste.querySelector('.ant-select-selector, .ant-select-content') ?? liste);
  fireEvent.click(
    await waitFor(() => {
      const o = [...document.querySelectorAll('.ant-select-item-option')].filter((x) => x.textContent === libelle).at(-1);
      if (!o) throw new Error(`option « ${libelle} » pas encore affichée`);
      return o;
    }, { timeout: 20_000 }),
  );
}
export const enregistrer = (id: string) => {
  const el = champ(id);
  const zone = el.closest('.ant-modal') ?? el.closest('form')!;
  fireEvent.click([...zone.querySelectorAll('button')].find((b) => /Enregistrer/.test(b.textContent ?? ''))!);
};
export const envois = () => etat.appels.map((a) => [a.method, a.path, a.body]);
export const refusNomme = async (libelle: string) => {
  const messages = await screen.findAllByText(/quelqu’un d’autre a modifié/, {}, { timeout: 20_000 });
  expect(messages.at(-1)!.textContent).toContain(`« ${libelle} »`);
};
