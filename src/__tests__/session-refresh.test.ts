import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A15-6 : un seul renouvellement de session pour toute la page et tous les onglets (tests repris de wisal-front, A05-1).
 * Faux serveur avec la règle réelle de l'API (rotateSession) : un jeton de renouvellement présenté deux fois révoque
 * toute la session. Les onglets sont des copies séparées des modules de l'admin, avec les mêmes cookies et le même stockage.
 */
type Refresh = 'normal' | 'refused' | 'down' | 'hang';

function createServer() {
  const jar = { access: 'expired', refresh: 'r1', csrf: '' };
  const server = { jar, refreshes: 0, reuse: false, clearsCookies: true, mode: 'normal' as Refresh, toujours401: null as string | null, refreshStatus: 0, calls: [] as string[] };
  const used = new Set<string>();
  let n = 1;
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const handler = async (input: string | URL, init: RequestInit = {}): Promise<Response> => {
    const path = new URL(String(input)).pathname;
    const method = init.method ?? 'GET';
    server.calls.push(`${method} ${path}`);
    // Cookies envoyés au départ de la requête, comme dans un navigateur
    const sent = { ...jar };
    await wait(5);
    if (path === '/api/auth/csrf') {
      jar.csrf = `c${++n}`;
      return json(200, { csrfToken: jar.csrf });
    }
    if (method !== 'GET' && (init.headers as Record<string, string>)['X-CSRF-Token'] !== sent.csrf) return json(403, { code: 'CSRF_INVALID', message: 'Jeton invalide.' });
    if (path === '/api/auth/refresh') {
      server.refreshes++;
      // Comme fetch : un signal déjà abandonné rejette tout de suite (l'événement « abort » ne revient pas)
      if (server.mode === 'hang') {
        return new Promise((_, reject) => {
          if (init.signal?.aborted) reject(init.signal.reason);
          else init.signal?.addEventListener('abort', () => reject(init.signal!.reason));
        });
      }
      if (server.refreshStatus) return json(server.refreshStatus, { code: 'ERROR', message: 'Refus.' });
      if (server.mode === 'down') return json(503, { code: 'ERROR', message: 'Panne' });
      if (server.mode === 'refused' || used.has(sent.refresh) || server.reuse) {
        if (used.has(sent.refresh)) server.reuse = true;
        if (server.clearsCookies) jar.access = jar.refresh = '';
        return json(401, { code: 'UNAUTHORIZED', message: 'Session expirée. Reconnectez-vous.' });
      }
      used.add(sent.refresh);
      await wait(10);
      jar.refresh = `r${++n}`;
      jar.access = 'valid';
      return json(200, { ok: true });
    }
    if (server.toujours401) return json(401, { code: server.toujours401, message: 'Refus.' });
    if (sent.access !== 'valid' || server.reuse) return json(401, { code: 'TOKEN_EXPIRED', message: 'Session expirée.' });
    return json(200, { path });
  };
  return { ...server, server, handler };
}

function fakeStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

/** Verrou exclusif de navigator.locks, partagé par les onglets. */
function fakeLocks() {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    request: <T,>(_name: string, _opts: object, cb: () => Promise<T>) => {
      const p = tail.then(cb);
      tail = p.catch(() => undefined);
      return p;
    },
  };
}

/** Un onglet : ses propres copies des modules (promesses et jeton CSRF en mémoire séparés). */
async function openTab() {
  vi.resetModules();
  const [api, session] = await Promise.all([import('@/lib/api'), import('@/lib/session-refresh')]);
  return { ...api, ...session };
}

let s: ReturnType<typeof createServer>['server'];
beforeEach(() => {
  const { server, handler } = createServer();
  s = server;
  vi.stubGlobal('fetch', handler);
  vi.stubGlobal('localStorage', fakeStorage());
  vi.stubGlobal('navigator', { locks: fakeLocks() });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('renouvellement de session (A15-6)', () => {
  it('requêtes simultanées : un seul renouvellement, toutes aboutissent', async () => {
    const tab = await openTab();
    const res = await Promise.all([
      tab.api<{ path: string }>('/api/admin/chat'),
      tab.api<{ path: string }>('/api/admin/team-notifications/feed'),
      tab.api<{ path: string }>('/api/admin/crm/stats'),
      tab.api<{ path: string }>('/api/admin/crm/config/stages', { body: { qty: 1 } }),
    ]);
    expect(res.map((r) => r.path)).toEqual(['/api/admin/chat', '/api/admin/team-notifications/feed', '/api/admin/crm/stats', '/api/admin/crm/config/stages']);
    expect(s.refreshes).toBe(1);
    expect(s.reuse).toBe(false);
  });

  it.each([
    ['avec navigator.locks', true],
    ['sans navigator.locks (repli localStorage)', false],
  ])('deux onglets en même temps : un seul renouvellement, %s', async (_label, locks) => {
    if (!locks) vi.stubGlobal('navigator', {});
    const a = await openTab();
    const b = await openTab();
    await Promise.all([a.api('/api/admin/chat'), b.api('/api/admin/chat'), b.api('/api/admin/crm/stats'), a.api('/api/auth/me')]);
    expect(s.refreshes).toBe(1);
    expect(s.reuse).toBe(false);
  });

  it('une requête partie avant un renouvellement et refusée après ne renouvelle pas une seconde fois', async () => {
    const tab = await openTab();
    const before = Date.now() - 1;
    await tab.api('/api/admin/chat');
    expect(await tab.renewSession(before)).toBe('ok');
    expect(s.refreshes).toBe(1);
  });

  it('jeton suivant expiré plus tard : nouveau renouvellement', async () => {
    const tab = await openTab();
    await tab.api('/api/admin/chat');
    await new Promise((r) => setTimeout(r, 5));
    s.jar.access = 'expired';
    await tab.api('/api/admin/chat');
    expect(s.refreshes).toBe(2);
    expect(s.reuse).toBe(false);
  });

  it('renouvellement refusé : 401 pour chaque requête et écran prévenu', async () => {
    s.mode = 'refused';
    const tab = await openTab();
    const end = vi.fn();
    const off = tab.onSessionEnded(end);
    const res = await Promise.allSettled([tab.api('/api/admin/chat'), tab.api('/api/auth/me')]);
    expect(res.map((r) => (r as PromiseRejectedResult).reason.status)).toEqual([401, 401]);
    expect(end).toHaveBeenCalledTimes(1);
    off();
  });

  it('API en panne pendant le renouvellement : erreur de connexion, pas une déconnexion', async () => {
    s.mode = 'down';
    const tab = await openTab();
    const end = vi.fn();
    tab.onSessionEnded(end);
    const e = await tab.api('/api/admin/chat').catch((x: unknown) => x);
    expect(e).not.toBeInstanceOf(tab.ApiError);
    expect(tab.errorMessage(e)).toMatch(/Connexion à l’API impossible/);
    expect(end).not.toHaveBeenCalled();
    s.mode = 'normal';
    await expect(tab.api('/api/admin/chat')).resolves.toBeTruthy();
  });

  it('renouvellement sans réponse : abandonné après le délai, le verrou est rendu aux autres onglets', async () => {
    // Délai du renouvellement raccourci (15 s → 40 ms)
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => timeout(ms === 15_000 ? 40 : ms));
    s.mode = 'hang';
    const a = await openTab();
    const b = await openTab();
    await expect(a.api('/api/admin/chat')).rejects.toThrow('SESSION_RENEWAL_UNAVAILABLE');
    s.mode = 'normal';
    await expect(b.api('/api/admin/chat')).resolves.toBeTruthy();
  });

  it('jeton CSRF remplacé par un autre onglet : l’écriture est renvoyée une fois avec un jeton frais', async () => {
    s.jar.access = 'valid';
    const a = await openTab();
    const b = await openTab();
    await a.api('/api/x', { body: {} });
    await b.api('/api/x', { body: {} });
    await expect(a.api('/api/x', { body: {} })).resolves.toEqual({ path: '/api/x' });
  });

  it('verrou gardé trop longtemps par un autre onglet : attente bornée, aucun renouvellement ni déconnexion', async () => {
    // Attente du verrou raccourcie (30 s → 40 ms) ; le verrou respecte le signal d'abandon, comme dans un navigateur
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => timeout(ms === 30_000 ? 40 : ms));
    const request = (_name: string, opts: { signal: AbortSignal }) => new Promise((_, reject) => opts.signal.addEventListener('abort', () => reject(opts.signal.reason)));
    vi.stubGlobal('navigator', { locks: { request } });
    const tab = await openTab();
    const end = vi.fn();
    tab.onSessionEnded(end);
    await expect(tab.api('/api/admin/chat')).rejects.toThrow('SESSION_RENEWAL_UNAVAILABLE');
    expect(s.refreshes).toBe(0);
    expect(end).not.toHaveBeenCalled();
    // Verrou rendu : la session est toujours bonne
    vi.stubGlobal('navigator', { locks: fakeLocks() });
    await expect(tab.api('/api/admin/chat')).resolves.toBeTruthy();
  });

  it.each(['lecture', 'écriture'])('401 juste après un renouvellement réussi (compte désactivé) : fin de session signalée, aucune boucle (%s)', async (kind) => {
    const tab = await openTab();
    const end = vi.fn();
    tab.onSessionEnded(end);
    s.toujours401 = 'UNAUTHORIZED';
    await expect(tab.api('/api/admin/chat', kind === 'écriture' ? { body: {} } : {})).rejects.toMatchObject({ status: 401 });
    expect(end).toHaveBeenCalledTimes(1);
    expect(s.refreshes).toBe(1);
    expect(s.calls.filter((c) => c.endsWith('/api/admin/chat'))).toHaveLength(2);
  });

  it.each(['lecture', 'écriture'])('panne de l’API vue comme un jeton expiré après un renouvellement réussi : erreur, jamais une fin de session (G1, %s)', async (kind) => {
    const tab = await openTab();
    const end = vi.fn();
    tab.onSessionEnded(end);
    s.toujours401 = 'TOKEN_EXPIRED';
    await expect(tab.api('/api/admin/chat', kind === 'écriture' ? { body: {} } : {})).rejects.toThrow(kind === 'écriture' ? /rien n’a été envoyé/ : 'SESSION_RENEWAL_UNAVAILABLE');
    expect(end).not.toHaveBeenCalled();
    s.toujours401 = null;
    await expect(tab.api('/api/admin/chat')).resolves.toBeTruthy();
  });

  it.each([404, 403, 400])('renouvellement en %i (mise à jour du serveur…) : panne, pas une fin de session (G1, G4)', async (status) => {
    const tab = await openTab();
    const end = vi.fn();
    tab.onSessionEnded(end);
    s.refreshStatus = status;
    await expect(tab.api('/api/auth/me')).rejects.toThrow('SESSION_RENEWAL_UNAVAILABLE');
    expect(end).not.toHaveBeenCalled();
  });

  it('« Moi » au retour après 15 minutes : session renouvelée, pas de renvoi vers la connexion', async () => {
    const tab = await openTab();
    await expect(tab.api('/api/auth/me')).resolves.toEqual({ path: '/api/auth/me' });
    expect(s.refreshes).toBe(1);
  });

  it('verrou et dates propres à l’admin (le site peut être servi par la même origine en développement)', async () => {
    const names: string[] = [];
    vi.stubGlobal('navigator', { locks: { request: (name: string, _o: object, cb: () => Promise<unknown>) => (names.push(name), cb()) } });
    const keys = vi.spyOn(localStorage, 'setItem');
    const tab = await openTab();
    await tab.api('/api/admin/chat');
    expect(names).toEqual(['wisal-admin-session-refresh']);
    expect(keys.mock.calls.map(([k]) => k)).toEqual(['wisal-admin.session.renouvelee']);
  });

  it('mauvais mot de passe : aucun renouvellement tenté', async () => {
    const tab = await openTab();
    await expect(tab.api('/api/auth/login', { body: {} })).rejects.toMatchObject({ status: 401 });
    expect(s.refreshes).toBe(0);
  });
});
