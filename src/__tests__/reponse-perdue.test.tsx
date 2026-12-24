// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { installerNavigateur } from './aide/ecran';
import { champ, page } from './aide/collegue';

/**
 * Réponse perdue (J1, J2) : une écriture partie sans réponse sûre est « peut-être faite ». L'écran relit ses données, ne dit jamais
 * « réessayez », et le même geste repart avec la même clé d'envoi. Vrai client de l'API, réseau simulé.
 */
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('user=x1&nom=Compte'), useRouter: () => ({ replace() {}, push() {} }), usePathname: () => '/credits', useParams: () => ({}) }));
const partis: string[] = [];
vi.mock('@/lib/navigation', () => ({ hardRedirect: (u: string) => void partis.push(u) }));
const { api, ApiError, errorMessage, resetCsrf } = await import('@/lib/api');
const { Providers } = await import('@/components/providers');
type Envoi = { method: string; path: string; key: string | null };
type Reponse = () => Response | Promise<Response>;
const json = (status: number, body: unknown) => () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const coupure: Reponse = () => Promise.reject(new TypeError('Failed to fetch'));
const s = { envois: [] as Envoi[], cles: true, ecriture: json(200, {}) as Reponse, lecture: ((): Reponse => json(200, {})) as (path: string) => Reponse, csrf: true };
beforeAll(installerNavigateur);
beforeEach(() => {
  Object.assign(s, { envois: [], cles: true, ecriture: json(200, {}), lecture: () => json(200, {}), csrf: true });
  resetCsrf();
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = new URL(url).pathname;
    const method = init.method ?? 'GET';
    if (path === '/api/auth/csrf') {
      if (!s.csrf) throw new TypeError('Failed to fetch');
      return json(200, { csrfToken: 'c', ...(s.cles ? { idempotency: true } : {}) })();
    }
    s.envois.push({ method, path, key: new Headers(init.headers).get('Idempotency-Key') });
    const reponse = method === 'GET' ? s.lecture(path)() : s.ecriture();
    return init.signal ? Promise.race([reponse, new Promise<never>((_, non) => (init.signal!.aborted ? non(init.signal!.reason) : init.signal!.addEventListener('abort', () => non(init.signal!.reason))))]) : reponse;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const ecrire = (body: unknown = { a: 1 }) => api('/api/x', { body });
const echec = (p: Promise<unknown>) => p.then(() => Promise.reject(new Error('aurait dû échouer')), (e: unknown) => e);
const cles = () => s.envois.filter((e) => e.method !== 'GET').map((e) => e.key);

describe('message', () => {
  it.each([
    ['coupure réseau', coupure],
    ['504 du serveur intermédiaire', () => new Response('<html>', { status: 504 })],
    ['502', () => new Response('', { status: 502 })],
    ['503 sans précision de l’API', json(503, { code: 'SERVICE_UNAVAILABLE', message: 'Réessayez dans quelques instants.' })],
  ] as [string, Reponse][])('%s : « peut-être fait », jamais « réessayez »', async (_n, reponse) => {
    s.ecriture = reponse;
    const e = await echec(ecrire());
    expect(e).toBeInstanceOf(ApiError);
    expect((e as { code: string }).code).toBe('NO_ANSWER');
    expect(errorMessage(e)).toMatch(/peut-être/);
    expect(errorMessage(e)).not.toMatch(/réessayez/i);
  });
  it('503 expliqué par l’API : son message est gardé, rien n’est douteux', async () => {
    s.ecriture = json(503, { code: 'STORAGE_FULL', message: 'Les envois de fichiers sont suspendus.' });
    expect(await echec(ecrire())).toMatchObject({ code: 'STORAGE_FULL', message: 'Les envois de fichiers sont suspendus.' });
  });
  it('jeton jamais obtenu : l’écriture n’est pas partie, et c’est dit', async () => {
    s.csrf = false;
    expect(errorMessage(await echec(ecrire()))).toMatch(/rien n’a été envoyé/i);
    expect(s.envois).toEqual([]);
  });
  it('lecture sans réponse (J2) : abandonnée après 30 s, rien n’a été envoyé', async () => {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => timeout(ms === 30_000 ? 30 : ms));
    s.lecture = () => () => new Promise(() => undefined);
    expect(errorMessage(await echec(api('/api/y')))).toMatch(/rien n’a été envoyé/i);
  });
});

describe('clé d’envoi', () => {
  it('API qui ne l’annonce pas : aucun en-tête (son CORS le refuserait, et bloquerait toute écriture)', async () => {
    s.cles = false;
    await ecrire();
    expect(cles()).toEqual([null]);
  });
  it('même geste après une réponse perdue : même clé ; après une réponse sûre : clé neuve', async () => {
    s.ecriture = coupure;
    await echec(ecrire());
    s.ecriture = json(200, {});
    await ecrire();
    await ecrire();
    const [a, b, c] = cles();
    expect(a).toMatch(/^[0-9a-f-]{36}$/);
    expect(b).toBe(a);
    expect(c).not.toBe(a);
  });
  it('contenu changé, ou refus de l’API : clé neuve', async () => {
    s.ecriture = coupure;
    await echec(ecrire({ a: 1 }));
    s.ecriture = json(400, { code: 'VALIDATION_ERROR', message: 'Non' });
    await echec(ecrire({ a: 2 }));
    await echec(ecrire({ a: 2 }));
    expect(new Set(cles()).size).toBe(3);
  });
  it('409, premier envoi encore en cours : attendu, puis renvoyé avec la même clé', async () => {
    let n = 0;
    s.ecriture = () => (n++ < 2 ? new Response(JSON.stringify({ code: 'IDEMPOTENCY_IN_PROGRESS', message: 'En cours.' }), { status: 409, headers: { 'Retry-After': '0' } }) : json(200, { solde: 15 })());
    expect(await ecrire()).toEqual({ solde: 15 });
    expect(cles()).toHaveLength(3);
    expect(new Set(cles()).size).toBe(1);
  });
  it('409 sans fin : « peut-être fait », clé gardée', async () => {
    s.ecriture = () => new Response(JSON.stringify({ code: 'IDEMPOTENCY_IN_PROGRESS', message: 'En cours.' }), { status: 409, headers: { 'Retry-After': '0' } });
    expect(await echec(ecrire())).toMatchObject({ code: 'NO_ANSWER' });
    s.ecriture = json(200, {});
    await ecrire();
    expect(new Set(cles()).size).toBe(1);
  });
  it('N3 : réponse perdue, puis jeton ou session impossibles à renouveler : « peut-être fait », jamais « rien n’a été envoyé »', async () => {
    s.ecriture = coupure;
    await echec(ecrire());
    resetCsrf();
    s.csrf = false;
    const e = await echec(ecrire());
    expect(errorMessage(e)).toMatch(/peut-être/);
    // Même pour une lecture ou un autre geste, tant que le premier reste incertain
    s.lecture = () => () => Promise.reject(Object.assign(new Error('délai'), { name: 'TimeoutError' }));
    for (const p of [ecrire({ autre: 1 }), api('/api/y')]) expect(errorMessage(await echec(p))).not.toMatch(/rien n’a été envoyé/i);
    // Réponse sûre obtenue pour ce geste : le message habituel revient
    s.csrf = true;
    s.ecriture = json(200, {});
    await ecrire();
    expect(errorMessage(await echec(api('/api/y')))).toMatch(/rien n’a été envoyé/i);
  });
  it('N4 : API revenue en arrière pendant que la page est ouverte : un seul envoi incertain, puis plus d’en-tête', async () => {
    await ecrire({ a: 0 });
    s.cles = false;
    // CORS de l'ancienne API : tout envoi avec l'en-tête est bloqué par le navigateur
    s.ecriture = () => (s.envois.at(-1)!.key ? coupure() : json(200, { fait: true })());
    await echec(ecrire());
    expect(await ecrire()).toEqual({ fait: true });
    expect(cles().at(-1)).toBeNull();
  });
  it('422, clé déjà prise par un autre contenu : écran à relire, puis clé neuve', async () => {
    s.ecriture = json(422, { code: 'IDEMPOTENCY_KEY_REUSED', message: 'Clé déjà utilisée.' });
    expect(await echec(ecrire())).toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED', message: 'Clé déjà utilisée.', details: { doubt: true } });
    s.ecriture = json(200, {});
    await ecrire();
    expect(new Set(cles()).size).toBe(2);
  });
  it('ni sur une lecture, ni sur la connexion', async () => {
    await api('/api/y');
    await api('/api/auth/logout', { method: 'POST' });
    expect(s.envois.map((e) => e.key)).toEqual([null, null]);
  });
});

describe('écran relu', { timeout: 90_000 }, () => {
  const montrer = (n: ReactNode) => render(<Providers>{n}</Providers>);
  const CREDITS = '/api/admin/credits/x1';
  const solde = () => document.querySelector('.ant-statistic-content-value')?.textContent;
  const ajouter = async () => {
    await waitFor(() => expect(solde()).toBe('5'), { timeout: 40_000 });
    fireEvent.change(champ('amount'), { target: { value: '10' } });
    fireEvent.change(champ('note'), { target: { value: 'Virement' } });
    fireEvent.click(screen.getByText('Enregistrer'));
  };
  it('crédits : ajout fait, réponse perdue ; le solde et l’historique sont relus', async () => {
    let balance = 5;
    s.lecture = (p) => json(200, p === CREDITS ? { balance, history: [] } : {});
    s.ecriture = () => {
      balance = 15;
      return coupure();
    };
    montrer(await page(import('@/app/(admin)/credits/page')));
    await ajouter();
    expect(await screen.findByText(/peut-être/, {}, { timeout: 20_000 })).toBeTruthy();
    await waitFor(() => expect(solde()).toBe('15'), { timeout: 20_000 });
    expect(champ('note').value).toBe('Virement');
  });
  it('N1, crédits : réponse rejouée : « déjà enregistré », vrai solde, jamais « Nouveau solde » ; l’envoi suivant ajoute vraiment', async () => {
    let balance = 5;
    let premiere: string | null = null;
    s.lecture = (p) => json(200, p === CREDITS ? { balance, history: [] } : {});
    s.ecriture = () => {
      const { key } = s.envois.at(-1)!;
      if (key === premiere) return new Response(JSON.stringify({ balance: 15 }), { status: 200, headers: { 'Idempotent-Replayed': 'true' } });
      balance += 10;
      if (premiere !== null) return json(200, { balance })();
      premiere = key;
      return coupure();
    };
    montrer(await page(import('@/app/(admin)/credits/page')));
    await ajouter();
    await waitFor(() => expect(solde()).toBe('15'), { timeout: 20_000 });
    fireEvent.click(screen.getByText('Enregistrer'));
    expect(await screen.findByText(/Déjà enregistré : votre premier envoi avait bien été pris en compte, rien n’a été ajouté cette fois/, {}, { timeout: 20_000 })).toBeTruthy();
    expect(screen.queryByText(/Nouveau solde/)).toBeNull();
    expect(solde()).toBe('15');
    fireEvent.change(champ('amount'), { target: { value: '10' } });
    fireEvent.change(champ('note'), { target: { value: 'Virement' } });
    fireEvent.click(screen.getByText('Enregistrer'));
    expect(await screen.findByText('Nouveau solde : 25', {}, { timeout: 20_000 })).toBeTruthy();
    expect(new Set(cles()).size).toBe(2);
  });
  it('Q2 : deux actions au même instant, corps vide et réponse transformée : seule la rejouée est dite « déjà enregistrée »', async () => {
    const { useAction } = await import('@/lib/hooks');
    let lache: () => void = () => undefined;
    function Ecran() {
      const lente = useAction(() => api('/api/lent', { body: {} }), { success: 'Lente faite' });
      const vide = useAction(() => api('/api/vide', { method: 'POST' }), { success: 'Invitation renvoyée' });
      const transforme = useAction(() => api<{ id: string }>('/api/transforme', { body: {} }).then((r) => ({ ...r, plus: 1 })), { success: 'Créée' });
      return <><button onClick={() => lente.mutate(undefined)}>Lente</button><button onClick={() => vide.mutate(undefined)}>Vide</button><button onClick={() => transforme.mutate(undefined)}>Transforme</button></>;
    }
    s.ecriture = () => {
      const { path } = s.envois.at(-1)!;
      if (path === '/api/lent') return new Promise((ok) => (lache = () => ok(new Response('{}', { status: 200 }))));
      return new Response(path === '/api/vide' ? null : '{"id":"1"}', { status: path === '/api/vide' ? 204 : 200, headers: { 'Idempotent-Replayed': 'true' } });
    };
    montrer(<Ecran />);
    fireEvent.click(await screen.findByText('Lente'));
    await waitFor(() => expect(s.envois.some((e) => e.path === '/api/lent')).toBe(true));
    fireEvent.click(screen.getByText('Vide'));
    fireEvent.click(screen.getByText('Transforme'));
    await waitFor(() => expect(screen.getAllByText(/Déjà enregistré/)).toHaveLength(2), { timeout: 20_000 });
    expect(screen.queryByText('Invitation renvoyée')).toBeNull();
    expect(screen.queryByText('Créée')).toBeNull();
    lache();
    expect(await screen.findByText('Lente faite', {}, { timeout: 20_000 })).toBeTruthy();
    expect(screen.getAllByText(/Déjà enregistré/)).toHaveLength(2);
  });
  it('Q2 : réponse rejouée : la fenêtre se ferme comme après un enregistrement', async () => {
    const { saved, useAction } = await import('@/lib/hooks');
    const fait = vi.fn();
    let fini: Promise<boolean> | undefined;
    function Ecran() {
      const a = useAction(() => api('/api/x', { method: 'POST' }), { onSuccess: fait });
      return <button onClick={() => (fini = saved(a.mutateAsync(undefined)))}>Agir</button>;
    }
    s.ecriture = () => new Response(null, { status: 204, headers: { 'Idempotent-Replayed': 'true' } });
    montrer(<Ecran />);
    fireEvent.click(await screen.findByText('Agir'));
    expect(await fini).toBe(true);
    expect(fait).toHaveBeenCalledTimes(1);
  });
  it('crédits : relecture impossible aussi : solde inconnu, jamais l’ancien', async () => {
    let coupe = false;
    s.lecture = (p) => (coupe ? coupure : json(200, p === CREDITS ? { balance: 5, history: [] } : {}));
    s.ecriture = () => {
      coupe = true;
      return coupure();
    };
    montrer(await page(import('@/app/(admin)/credits/page')));
    await ajouter();
    await waitFor(() => expect(document.body.textContent).toMatch(/Solde inconnu/), { timeout: 20_000 });
    expect(solde()).toBe('—');
  });
  it('tableau lu par l’écran lui-même : relu aussi', async () => {
    const { ProTable } = await import('@/components/pro-table');
    const { useAction } = await import('@/lib/hooks');
    const lire = vi.fn(async () => ({ data: [], success: true }));
    function Ecran() {
      const a = useAction(() => ecrire());
      return (
        <>
          <button onClick={() => a.mutate(undefined)}>Agir</button>
          <ProTable rowKey="id" search={false} columns={[]} request={lire} />
        </>
      );
    }
    s.ecriture = coupure;
    montrer(<Ecran />);
    await waitFor(() => expect(lire).toHaveBeenCalledTimes(1), { timeout: 20_000 });
    fireEvent.click(screen.getByText('Agir'));
    await waitFor(() => expect(lire).toHaveBeenCalledTimes(2), { timeout: 20_000 });
  });
  it('seconde étape sans réponse (J4) : « peut-être », pas « non »', async () => {
    const { inOrder } = await import('@/lib/hooks');
    s.ecriture = coupure;
    const e = await echec(inOrder([async () => undefined, () => ecrire()]));
    expect(errorMessage(e)).toMatch(/peut-être/);
    expect(errorMessage(e)).not.toMatch(/les suivantes non/);
  });
});

describe('déconnexion, base coupée (B8-9)', { timeout: 60_000 }, () => {
  const ouvrir = async () => {
    const { useLogout } = await import('@/lib/session');
    function Ecran() {
      const sortir = useLogout();
      return <button onClick={() => void sortir()}>Sortir</button>;
    }
    partis.length = 0;
    render(<Providers><Ecran /></Providers>);
    fireEvent.click(await screen.findByText('Sortir'));
  };
  const panne = json(503, { code: 'SERVICE_UNAVAILABLE', message: 'Service momentanément indisponible.' });
  it('503 de l’API, qui a effacé les cookies : écran vidé, connexion, avec l’explication', async () => {
    s.ecriture = panne;
    await ouvrir();
    await waitFor(() => expect(partis).toEqual(['/connexion?deconnexion=poste']), { timeout: 20_000 });
    expect(screen.queryByText(/toujours ouverte sur ce poste/)).toBeNull();
  });
  it.each([
    ['API d’avant, qui garde les cookies', false, panne],
    ['coupure réseau', true, coupure],
    ['503 d’un serveur intermédiaire', true, (() => new Response('<html>', { status: 503 })) as Reponse],
  ])('%s : la session est toujours là, on reste', async (_n, recente, reponse) => {
    s.cles = recente;
    s.ecriture = reponse;
    await ouvrir();
    expect(await screen.findByText(/votre session est toujours ouverte sur ce poste/, {}, { timeout: 20_000 })).toBeTruthy();
    expect(partis).toEqual([]);
  });
});

describe('« Déconnecter tous les appareils »', { timeout: 60_000 }, () => {
  const TOUS = '/api/auth/logout-all';
  /** Réponse de chaque route de déconnexion. */
  const jouer = async (tous: Reponse, simple: Reponse) => {
    s.ecriture = () => (s.envois.at(-1)!.path === TOUS ? tous() : simple());
    const { useLogoutAll } = await import('@/lib/session');
    function Ecran() {
      const sortir = useLogoutAll();
      return <button onClick={() => void sortir()}>Partout</button>;
    }
    partis.length = 0;
    render(<Providers><Ecran /></Providers>);
    fireEvent.click(await screen.findByText('Partout'));
  };
  const fait: Reponse = () => new Response(null, { status: 204 });
  const panne = json(503, { code: 'SERVICE_UNAVAILABLE', message: 'Service momentanément indisponible.' });
  const chemins = () => s.envois.map((e) => e.path);
  it('fait : ce poste retourne à la connexion', async () => {
    await jouer(fait, fait);
    await waitFor(() => expect(partis).toEqual(['/connexion']), { timeout: 20_000 });
    expect(chemins()).toEqual([TOUS]);
  });
  it('503 : les autres appareils ne sont pas fermés, et c’est dit ; ce poste l’est par la déconnexion simple', async () => {
    await jouer(panne, fait);
    await waitFor(() => expect(partis).toEqual(['/connexion?deconnexion=autres']), { timeout: 20_000 });
    expect(chemins()).toEqual([TOUS, '/api/auth/logout']);
  });
  it('503 aux deux : même traitement que la déconnexion simple', async () => {
    await jouer(panne, panne);
    await waitFor(() => expect(partis).toEqual(['/connexion?deconnexion=poste']), { timeout: 20_000 });
  });
  it('réseau coupé : rien n’est annoncé comme fermé, on reste', async () => {
    await jouer(coupure, fait);
    expect(await screen.findByText(/vos appareils sont peut-être toujours connectés/i, {}, { timeout: 20_000 })).toBeTruthy();
    expect(partis).toEqual([]);
    expect(chemins()).toEqual([TOUS]);
  });
});
