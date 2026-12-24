import { env } from './env';

/**
 * Session du navigateur : jeton CSRF et renouvellement partagés par tous les appels à l'API (A15-6, repris de wisal-front, A05-1).
 *
 * L'API fait tourner le jeton de renouvellement : présenté deux fois, il passe pour volé et toute la session est
 * révoquée. Il ne doit donc jamais y avoir deux renouvellements en même temps, ni dans la page, ni entre deux onglets :
 *  - dans la page : une seule promesse en cours, attendue par toutes les requêtes ;
 *  - entre onglets : un verrou (navigator.locks, sinon un bail dans localStorage), puis la date du dernier
 *    renouvellement réussi, pour qu'un onglet qui a attendu ne renouvelle pas une seconde fois.
 * Tout est borné dans le temps : un appel sans réponse libère le verrou et ne bloque pas les autres onglets.
 *
 * Même fichier que `src/lib/session-refresh.ts` de wisal-front, aux noms de verrou et de stockage près et à `resetCsrf`
 * (déconnexion) : reporter ici toute correction faite là-bas. Limite : le site et l'admin ouverts dans le même navigateur
 * n'ont pas la même origine, donc pas le même verrou ; l'API tolère le jeton tout juste remplacé (S-1).
 */
const LOCK = 'wisal-admin-session-refresh';
const REFRESHED_AT = 'wisal-admin.session.renouvelee';
const LEASE = 'wisal-admin.session.verrou';
/** Délai maximal de l'obtention du jeton CSRF, puis du renouvellement (relance CSRF comprise). */
const CSRF_TIMEOUT = 10_000;
const REFRESH_TIMEOUT = 15_000;
/** Attente maximale du verrou, et durée d'un bail : au-dessus du temps que son détenteur peut prendre. */
const LOCK_TIMEOUT = 30_000;

/** `refused` : l'API ne reconnaît plus la session ; `unavailable` : pas de réponse, la session est peut-être toujours bonne. */
export type Renewal = 'ok' | 'refused' | 'unavailable';

const url = (path: string) => `${env.NEXT_PUBLIC_API_URL}${path}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- Jeton CSRF

/** Chaque lecture de /csrf remplace le cookie : un seul jeton pour toute la page, sinon les clients s'annulent entre eux. */
let csrfToken: Promise<string> | undefined;
/** L'API annonce avec le jeton qu'elle accepte l'en-tête `Idempotency-Key` ; sinon son CORS bloquerait toute écriture. */
let keys = false;
export const acceptsKeys = () => keys;

export function csrf(): Promise<string> {
  if (csrfToken) return csrfToken;
  const mine = fetch(url('/api/auth/csrf'), { credentials: 'include', signal: AbortSignal.timeout(CSRF_TIMEOUT) }).then(async (res) => {
    const body = (await res.json().catch(() => null)) as { csrfToken?: string; idempotency?: boolean } | null;
    if (!res.ok || !body?.csrfToken) throw new Error('CSRF');
    keys = body.idempotency === true;
    return body.csrfToken;
  });
  csrfToken = mine;
  // Un échec n'est pas gardé : l'appel suivant redemande un jeton
  mine.catch(() => {
    if (csrfToken === mine) csrfToken = undefined;
  });
  return mine;
}

/** Oublie le jeton CSRF (après déconnexion). */
export function resetCsrf() {
  csrfToken = undefined;
}

/** Le jeton `used` a été refusé (remplacé par un autre onglet) : oublié, sauf si une autre requête l'a déjà renouvelé. */
async function forgetCsrf(used: string) {
  if ((await csrfToken?.catch(() => undefined)) === used) csrfToken = undefined;
}

/** Envoi avec le jeton CSRF ; un seul nouvel essai s'il est périmé (la requête a été refusée avant tout traitement). */
async function sendWithCsrf(run: (csrf: string) => Promise<Response>): Promise<Response> {
  const token = await csrf();
  const res = await run(token);
  if (res.status !== 403) return res;
  const body = (await res.clone().json().catch(() => null)) as { code?: string } | null;
  if (body?.code !== 'CSRF_INVALID') return res;
  await forgetCsrf(token);
  return run(await csrf());
}

// ---------------------------------------------------------------- Verrou entre onglets

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch {
    return false; // stockage refusé (navigation privée stricte)
  }
}

/** Repli sans navigator.locks (page non sécurisée : développement en http hors localhost) : bail « identifiant|fin » dans localStorage, relu avant usage. */
async function withLease<T>(run: () => Promise<T>): Promise<T> {
  const id = Math.random().toString(36).slice(2);
  const giveUp = Date.now() + LOCK_TIMEOUT;
  const mine = () => read(LEASE)?.startsWith(`${id}|`) === true;
  while (!mine()) {
    if (Date.now() > giveUp) throw new Error('LOCK_TIMEOUT');
    const end = Number(read(LEASE)?.split('|')[1] ?? 0);
    // Libre ou expiré (onglet fermé) ; une fin trop lointaine vient d'une horloge reculée
    const free = end <= Date.now() || end > Date.now() + LOCK_TIMEOUT;
    if (free && !write(LEASE, `${id}|${Date.now() + LOCK_TIMEOUT}`)) return run();
    // Deux onglets ont pu écrire ensemble : après cette pause, seul le dernier retrouve son identifiant
    await sleep(50);
  }
  try {
    return await run();
  } finally {
    if (mine()) write(LEASE, null);
  }
}

function withTabLock<T>(run: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) return navigator.locks.request(LOCK, { signal: AbortSignal.timeout(LOCK_TIMEOUT) }, run) as Promise<T>;
  return withLease(run);
}

// ---------------------------------------------------------------- Renouvellement

let renewing: Promise<Renewal> | undefined;
let refreshedAt = 0;

/** Session déjà renouvelée (par une autre requête ou un autre onglet) depuis l'instant `t` ? */
function renewedSince(t: number): boolean {
  const last = Math.max(refreshedAt, Number(read(REFRESHED_AT)) || 0);
  return last > t && last <= Date.now();
}

const ended = new Set<() => void>();
/** Prévient l'écran quand la session est finie (renouvellement refusé, ou 401 juste après), pour une lecture comme pour une action. Rend la fonction de désabonnement. */
export function onSessionEnded(fn: () => void): () => void {
  ended.add(fn);
  return () => void ended.delete(fn);
}

async function refresh(): Promise<Renewal> {
  const signal = AbortSignal.timeout(REFRESH_TIMEOUT);
  const res = await sendWithCsrf((token) => fetch(url('/api/auth/refresh'), { method: 'POST', credentials: 'include', headers: { 'X-CSRF-Token': token }, signal }));
  if (res.ok) {
    refreshedAt = Date.now();
    write(REFRESHED_AT, String(refreshedAt));
    return 'ok';
  }
  // Seul un 401 dit que la session n'existe plus. Le reste (panne, limite de débit, serveur en cours de mise à jour) ne dit rien d'elle
  if (res.status !== 401) return 'unavailable';
  ended.forEach((fn) => fn());
  return 'refused';
}

/** Renouvelle la session une seule fois pour toutes les requêtes en attente. `since` : envoi de la requête qui a reçu 401. */
export function renewSession(since: number): Promise<Renewal> {
  if (renewedSince(since)) return Promise.resolve('ok');
  renewing ??= withTabLock(async () => (renewedSince(since) ? ('ok' as const) : refresh()))
    .catch(() => 'unavailable' as const)
    .finally(() => {
      renewing = undefined;
    });
  return renewing;
}

/**
 * Envoi d'une requête à l'API : jeton CSRF pour une écriture, renouvellement de la session sur 401 puis nouvel essai.
 * Renouvellement impossible faute de réponse : erreur réseau, jamais une fausse déconnexion.
 * Session vraiment finie : l'API a effacé les cookies en refusant le renouvellement ; un jeton expiré avait bien été
 * présenté (`TOKEN_EXPIRED`), la requête est donc renvoyée une fois sans lui. Une route ouverte à tous répond alors au
 * visiteur (panier, contact, fiche) ; une route réservée répond de nouveau 401.
 */
export async function fetchWithSession(method: string, run: (csrf?: string) => Promise<Response>, opts: { renew?: boolean } = {}): Promise<Response> {
  let sentAt = 0;
  const once = (token?: string) => {
    sentAt = Date.now();
    return run(token);
  };
  const send = () => (method === 'GET' ? once() : sendWithCsrf(once));
  const res = await send();
  if (res.status !== 401 || opts.renew === false) return res;
  const renewal = await renewSession(sentAt);
  if (renewal === 'unavailable') throw new Error('SESSION_RENEWAL_UNAVAILABLE');
  if (renewal === 'ok') {
    const again = await send();
    if (again.status !== 401) return again;
    // Jeton neuf jugé « expiré » : l'API répond ainsi à une panne de sa base (503 dans les versions suivantes), pas une fin de session
    const code = ((await again.clone().json().catch(() => null)) as { code?: string } | null)?.code;
    if (code === 'TOKEN_EXPIRED') throw new Error('SESSION_RENEWAL_UNAVAILABLE');
    // Encore 401 avec une session toute neuve (compte désactivé, session révoquée à l'instant) : c'est bien la fin
    ended.forEach((fn) => fn());
    return again;
  }
  const body = (await res.clone().json().catch(() => null)) as { code?: string } | null;
  return body?.code === 'TOKEN_EXPIRED' ? send() : res;
}
