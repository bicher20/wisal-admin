import { env } from './env';
import { acceptsKeys, fetchWithSession } from './session-refresh';

export { resetCsrf } from './session-refresh';

/** Erreur renvoyée par l'API Wisal : toujours { code, message, details? }, message en français. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function parse<T>(res: Response): Promise<T> {
  const body = await res.text().then(
    (t) => {
      try {
        return t ? JSON.parse(t) : null;
      } catch {
        return null; // réponse d'un serveur intermédiaire, qui n'est pas du JSON
      }
    },
    (e: unknown) => {
      // Réponse coupée en chemin : ne pas la prendre pour une réponse vide
      if (res.ok) throw e;
      return null;
    },
  );
  if (!res.ok) throw new ApiError(res.status, body?.code ?? 'ERROR', body?.message ?? 'Une erreur est survenue. Réessayez.', body?.details);
  return body as T;
}

type Query = Record<string, unknown>;

export function withQuery(path: string, query?: Query): string {
  if (!query) return path;
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if ((typeof v === 'string' && v !== '') || typeof v === 'number' || typeof v === 'boolean') p.set(k, String(v));
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}

/** Étapes de connexion : un 401 y dit « mauvais mot de passe » ou « code expiré », pas « session à renouveler ». */
const SIGN_IN = /^\/api\/auth\/(refresh|login|forgot-password|reset-password)(\/|$)/;

/** Une requête sans réponse ne bloque pas l'écran pour toujours. Fichiers et exports : le temps d'un envoi lent. */
const READ_TIMEOUT = 30_000;
const EXPORT_TIMEOUT = 120_000;
const WRITE_TIMEOUT = 60_000;
const FILES_TIMEOUT = 600_000;

/** Écriture partie, sans réponse sûre : délai, coupure, serveur intermédiaire en erreur. */
export const noAnswer = () => new ApiError(0, 'NO_ANSWER', 'Pas de réponse sûre du serveur : c’est peut-être fait. Vérifiez à l’écran avant de recommencer.');
const notSent = () => new ApiError(0, 'NOT_SENT', 'Le serveur ne répond pas : rien n’a été envoyé. Réessayez dans un instant.');
const codeOf = async (res: Response, status: number) => (res.status === status ? ((await res.clone().json().catch(() => null)) as { code?: string } | null)?.code : undefined);
const IN_PROGRESS_TRIES = 15;
/** 502, 503, 504 sans explication de l'API ; avec un code précis (envois suspendus, service non configuré), son refus est sûr. */
async function doubtful(res: Response): Promise<boolean> {
  if (![502, 503, 504].includes(res.status)) return false;
  const code = ((await res.clone().json().catch(() => null)) as { code?: string } | null)?.code;
  return !code || code === 'SERVICE_UNAVAILABLE';
}

/**
 * Clé d'envoi : une par geste, la même si la personne recommence ce geste après une réponse perdue. L'API rend alors sa première
 * réponse au lieu d'écrire deux fois. Un quart d'heure au plus : ensuite, le même contenu est un nouveau geste.
 */
const lost = new Map<string, { key: string; at: number }>();
const KEY_TTL = 15 * 60_000;
function newKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // Page en http hors localhost (développement)
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/**
 * Appel à l'API depuis le navigateur : cookies httpOnly, jeton CSRF sur toute écriture, renouvellement automatique de la
 * session (jeton d'accès de 15 min), partagé entre requêtes et onglets, puis nouvel essai.
 */
export async function apiResponse(path: string, init: { method?: string; body?: unknown; form?: FormData; query?: Query } = {}): Promise<Response> {
  const method = init.method ?? (init.body !== undefined || init.form ? 'POST' : 'GET');
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  const read = method === 'GET';
  const timeout = init.form ? FILES_TIMEOUT : !read ? WRITE_TIMEOUT : path.endsWith('.csv') ? EXPORT_TIMEOUT : READ_TIMEOUT;
  const body = init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined);
  // Un fichier ne se compare pas ; la connexion n'écrit rien en double
  const gesture = read || init.form || path.startsWith('/api/auth/') ? null : `${method} ${path} ${String(body)}`;
  const before = gesture === null ? undefined : lost.get(gesture);
  const key = before && Date.now() - before.at < KEY_TTL ? before.key : newKey();
  const doubt = () => {
    if (gesture !== null) lost.set(gesture, { key, at: Date.now() });
    return noAnswer();
  };
  const send = () => fetchWithSession(
    method,
    (csrf) =>
      fetch(`${env.NEXT_PUBLIC_API_URL}${withQuery(path, init.query)}`, {
        method,
        credentials: 'include',
        headers: { ...headers, ...(csrf ? { 'X-CSRF-Token': csrf } : {}), ...(gesture !== null && acceptsKeys() ? { 'Idempotency-Key': key } : {}) },
        body,
        signal: AbortSignal.timeout(timeout),
      }).catch((e: unknown) => {
        if (!read) throw doubt();
        throw (e as Error).name === 'TimeoutError' ? notSent() : e;
      }),
    { renew: !SIGN_IN.test(path) },
  ).catch((e: unknown) => {
    // Jeton ou session impossibles à obtenir : l'écriture elle-même n'est jamais partie
    throw read || e instanceof ApiError ? e : notSent();
  });
  let res = await send();
  // Premier envoi de ce geste encore en cours : sa réponse est attendue, avec la même clé
  for (let i = 0; gesture !== null && (await codeOf(res, 409)) === 'IDEMPOTENCY_IN_PROGRESS'; i++) {
    if (i === IN_PROGRESS_TRIES) throw doubt();
    const wait = Number(res.headers.get('Retry-After') ?? 1);
    await new Promise((r) => setTimeout(r, (Number.isFinite(wait) ? Math.min(wait, 5) : 1) * 1000));
    res = await send();
  }
  // Clé déjà prise par un autre contenu : quelque chose est parti, l'écran se relit ; le prochain envoi aura une clé neuve
  if (gesture !== null && (await codeOf(res, 422)) === 'IDEMPOTENCY_KEY_REUSED') {
    lost.delete(gesture);
    throw noAnswer();
  }
  if (!read && (await doubtful(res))) throw doubt();
  if (gesture !== null) lost.delete(gesture);
  return res;
}

export async function api<T>(path: string, init: Parameters<typeof apiResponse>[1] = {}): Promise<T> {
  const res = await apiResponse(path, init);
  return parse<T>(res).catch((e: unknown) => {
    if (e instanceof ApiError) throw e;
    throw (init.method ?? (init.body !== undefined || init.form ? 'POST' : 'GET')) === 'GET' ? notSent() : noAnswer();
  });
}

/** Message lisible pour l'utilisateur à partir de n'importe quelle erreur. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return 'Connexion à l’API impossible. Vérifiez votre réseau et réessayez.';
}

/** Message de l'API complété par les premières erreurs de champ (validation Zod). */
export function explain(e: unknown): string {
  const f = Object.entries(fieldErrors(e));
  return f.length ? `${errorMessage(e)} — ${f.map(([k, m]) => `${k.replace(/^data\./, '')} : ${m}`).slice(0, 3).join(' ; ')}` : errorMessage(e);
}

/**
 * Appel avec des champs que l'API en place ne connaît peut-être pas encore (admin livré avant elle) : ses schémas stricts
 * refusent alors tout le corps, avant tout traitement. La requête est renvoyée une fois sans ces champs, comme avant.
 */
export async function apiWithNewFields<T>(path: string, init: { method?: string; body: Record<string, unknown> }, fields: string[], onOldApi?: () => void): Promise<T> {
  try {
    return await api<T>(path, init);
  } catch (e) {
    const unknown = e instanceof ApiError && e.status === 400 && Array.isArray(e.details) && (e.details as { code?: string; path?: unknown[] }[]).some((i) => i.code === 'unrecognized_keys' && !i.path?.length);
    if (!unknown) throw e;
    onOldApi?.();
    return api<T>(path, { ...init, body: Object.fromEntries(Object.entries(init.body).filter(([k]) => !fields.includes(k))) });
  }
}

/** Écriture qui porte la version lue (`updatedAt`, `revision`) : l'API refuse (409) si elle a changé depuis. Sans version, ou API d'avant : envoi simple. */
export const apiWithVersion = <T>(path: string, init: { method?: string; body: Record<string, unknown> }, version: { updatedAt?: string; revision?: number }): Promise<T> => {
  const known = Object.fromEntries(Object.entries(version).filter(([, v]) => v !== undefined));
  const names = Object.keys(known);
  return names.length ? apiWithNewFields<T>(path, { ...init, body: { ...init.body, ...known } }, names) : api<T>(path, init);
};

/** Erreurs de validation (issues Zod de l'API) → { champ: message }. */
export function fieldErrors(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || !Array.isArray(e.details)) return {};
  const out: Record<string, string> = {};
  for (const i of e.details as { path?: (string | number)[]; message?: string }[]) {
    const k = i.path?.join('.');
    if (k && i.message && !out[k]) out[k] = i.message;
  }
  return out;
}
