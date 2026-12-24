// @vitest-environment jsdom
import { useQuery } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installerNavigateur } from './aide/ecran';

/** Fin de session ou changement de compte : plus rien du compte précédent à l'écran, ni en mémoire, ni gardé sur le poste. */
const COMPTE = 'wisal-admin.session.compte';
const EPINGLE = 'wisal-admin:epingle:listing:a1';
let moi: { id: string } | null = { id: 'alice' };
let panne: Error | null = null;
const partis: string[] = [];
let fin: () => void = () => undefined;
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('suite=/crm'), useRouter: () => ({ replace: (u: string) => partis.push(`doux:${u}`), push() {} }), usePathname: () => '/crm' }));
vi.mock('@/lib/navigation', () => ({ hardRedirect: (u: string) => void partis.push(u) }));
vi.mock('@/lib/session-refresh', async (orig) => ({ ...(await orig<typeof import('@/lib/session-refresh')>()), onSessionEnded: (fn: () => void) => ((fin = fn), () => undefined) }));
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return {
    ...real,
    api: vi.fn(async (path: string) => {
      if (path === '/api/auth/me') {
        if (panne) throw panne;
        if (!moi) throw new real.ApiError(401, 'UNAUTHORIZED', 'Connectez-vous.');
        return { ...moi, kind: 'staff', mfaEnabled: true, email: `${moi.id}@wisal.ma`, firstName: moi.id, lastName: 'K' };
      }
      if (path === '/donnees') return { texte: `Dossier de ${moi?.id}` };
      return {};
    }),
  };
});
const { Providers } = await import('@/components/providers');
const { useLogout, useMe } = await import('@/lib/session');
const { api, ApiError } = await import('@/lib/api');
const { AdminShell } = await import('@/components/admin-shell');
const { LoginForm } = await import('@/app/connexion/login-form');
beforeAll(installerNavigateur);
beforeEach(() => {
  moi = { id: 'alice' };
  panne = null;
  partis.length = 0;
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState(null, '', '/crm/12?onglet=notes');
});
afterEach(cleanup);

let relire: () => Promise<unknown> = async () => undefined;
function Ecran() {
  const me = useMe();
  const q = useQuery({ queryKey: ['donnees'], enabled: !!me.data, queryFn: () => api<{ texte: string }>('/donnees') });
  const sortir = useLogout();
  // eslint-disable-next-line react-hooks/globals -- poignée du test
  relire = me.refetch;
  return (
    <>
      <p>{me.data?.email}</p>
      <p>{q.data?.texte}</p>
      <button onClick={() => void sortir()}>Sortir</button>
    </>
  );
}
const ouvrir = async () => {
  render(<Providers><Ecran /></Providers>);
  expect(await screen.findByText('Dossier de alice', {}, { timeout: 20_000 })).toBeTruthy();
};
const rien = () => waitFor(() => expect(document.body.textContent).not.toMatch(/alice/), { timeout: 5_000 });
const autreOnglet = (newValue: string | null) => act(() => void window.dispatchEvent(new StorageEvent('storage', { key: COMPTE, newValue })));

describe('session finie ou autre compte', { timeout: 60_000 }, () => {
  it('session finie : écran vidé, retour à la connexion avec la page d’où l’on vient', async () => {
    await ouvrir();
    act(() => fin());
    await rien();
    await waitFor(() => expect(partis).toEqual([`/connexion?suite=${encodeURIComponent('/crm/12?onglet=notes')}`]));
    // Marque lue par les autres onglets : finie, pas une déconnexion voulue
    expect(localStorage.getItem(COMPTE)).toBe('finie');
  });
  it('personne de connecté : rien à vider, aucune redirection en plus', async () => {
    moi = null;
    render(<Providers><Ecran /></Providers>);
    await waitFor(() => expect(api).toHaveBeenCalled());
    act(() => fin());
    await new Promise((r) => setTimeout(r, 100));
    expect(partis).toEqual([]);
  });
  it('déconnexion dans un autre onglet : même chose ici', async () => {
    await ouvrir();
    autreOnglet(null);
    await rien();
    await waitFor(() => expect(partis[0]).toMatch(/^\/connexion/));
  });
  it('autre compte connecté dans un autre onglet : écran vidé puis page rechargée', async () => {
    await ouvrir();
    autreOnglet('bob');
    await rien();
    await waitFor(() => expect(partis).toEqual(['/crm/12?onglet=notes']));
  });
  it('même compte dans un autre onglet : rien ne bouge', async () => {
    await ouvrir();
    autreOnglet('alice');
    expect(screen.getByText('Dossier de alice')).toBeTruthy();
    expect(partis).toEqual([]);
  });
  it('« moi » relu et devenu quelqu’un d’autre : écran vidé puis page rechargée', async () => {
    await ouvrir();
    moi = { id: 'bob' };
    await act(async () => void (await relire()));
    await rien();
    await waitFor(() => expect(partis).toEqual(['/crm/12?onglet=notes']));
  });
  it.each([
    ['refus 403', () => new ApiError(403, 'FORBIDDEN', 'Accès refusé.')],
    ['panne 503', () => new ApiError(503, 'ERROR', 'Panne momentanée.')],
    ['réseau coupé', () => new TypeError('fetch failed')],
  ])('« moi » relu avec %s : rien n’est vidé (G1, G4)', async (_n, erreur) => {
    await ouvrir();
    panne = erreur();
    await act(async () => void (await relire()));
    expect(screen.getByText('Dossier de alice')).toBeTruthy();
    expect(partis).toEqual([]);
  });
  it('panne à l’ouverture de l’admin : dite, avec un nouvel essai, sans renvoi vers la connexion (G1)', async () => {
    panne = new ApiError(503, 'ERROR', 'Panne momentanée.');
    render(<Providers><AdminShell><p>Contenu</p></AdminShell></Providers>);
    expect(await screen.findByText(/Panne momentanée/, {}, { timeout: 20_000 })).toBeTruthy();
    expect(partis).toEqual([]);
    panne = null;
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Contenu', {}, { timeout: 20_000 })).toBeTruthy();
  });
  it('page vidée puis ressortie de la mémoire du navigateur : rechargée, jamais bloquée sur « Chargement… » (G4)', async () => {
    await ouvrir();
    act(() => fin());
    await waitFor(() => expect(partis).toHaveLength(1));
    const e = new Event('pageshow');
    Object.defineProperty(e, 'persisted', { value: true });
    act(() => void window.dispatchEvent(e));
    await waitFor(() => expect(partis).toHaveLength(2));
  });
  it('déconnexion : écran vidé, épingles non enregistrées effacées de ce poste', async () => {
    await ouvrir();
    localStorage.setItem(EPINGLE, '{}');
    fireEvent.click(screen.getByText('Sortir'));
    await rien();
    await waitFor(() => expect(partis).toEqual(['/connexion']));
    expect(localStorage.getItem(EPINGLE)).toBeNull();
  });
  it('épingle non enregistrée : retrouvée par le même compte, effacée pour un autre', async () => {
    localStorage.setItem(EPINGLE, '{}');
    await ouvrir();
    act(() => fin());
    await rien();
    cleanup();
    await ouvrir();
    expect(localStorage.getItem(EPINGLE)).toBe('{}');
    cleanup();
    moi = { id: 'bob' };
    render(<Providers><Ecran /></Providers>);
    expect(await screen.findByText('Dossier de bob', {}, { timeout: 20_000 })).toBeTruthy();
    expect(localStorage.getItem(EPINGLE)).toBeNull();
  });
  it('« Retour » du navigateur ressort la page de sa mémoire : elle est rechargée', async () => {
    await ouvrir();
    const e = new Event('pageshow');
    Object.defineProperty(e, 'persisted', { value: true });
    act(() => void window.dispatchEvent(e));
    await rien();
    await waitFor(() => expect(partis).toEqual(['/crm/12?onglet=notes']));
  });
  it('connexion : page chargée à neuf, aucune donnée d’avant réutilisée', async () => {
    render(<Providers><LoginForm /></Providers>);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'bob@wisal.ma' } });
    fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'secret-fictif' } });
    moi = { id: 'bob' };
    fireEvent.click(screen.getByRole('button', { name: /Se connecter/ }));
    await waitFor(() => expect(partis).toEqual(['/crm']), { timeout: 20_000 });
    expect(localStorage.getItem(COMPTE)).toBe('bob');
  });
});
