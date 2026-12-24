import { env } from './env';
import { fetchWithSession } from './session-refresh';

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
  const body = res.status === 204 ? null : await res.json().catch(() => null);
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

/** Une écriture sans réponse ne bloque pas l'écran pour toujours. Fichiers : le temps d'un envoi lent. */
const WRITE_TIMEOUT = 60_000;
const FILES_TIMEOUT = 600_000;

/**
 * Appel à l'API depuis le navigateur : cookies httpOnly, jeton CSRF sur toute écriture, renouvellement automatique de la
 * session (jeton d'accès de 15 min), partagé entre requêtes et onglets, puis nouvel essai.
 */
export async function apiResponse(path: string, init: { method?: string; body?: unknown; form?: FormData; query?: Query } = {}): Promise<Response> {
  const method = init.method ?? (init.body !== undefined || init.form ? 'POST' : 'GET');
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  const timeout = init.form ? FILES_TIMEOUT : method === 'GET' ? null : WRITE_TIMEOUT;
  const response = fetchWithSession(
    method,
    (csrf) =>
      fetch(`${env.NEXT_PUBLIC_API_URL}${withQuery(path, init.query)}`, {
        method,
        credentials: 'include',
        headers: csrf ? { ...headers, 'X-CSRF-Token': csrf } : headers,
        body: init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
        ...(timeout ? { signal: AbortSignal.timeout(timeout) } : {}),
      }),
    { renew: !SIGN_IN.test(path) },
  );
  return response.catch((e: unknown) => {
    if (!timeout || !(e instanceof Error) || e.name !== 'TimeoutError') throw e;
    throw new ApiError(0, 'NO_ANSWER', 'Pas de réponse du serveur. L’enregistrement a peut-être été fait : vérifiez avant de recommencer.');
  });
}

export async function api<T>(path: string, init: Parameters<typeof apiResponse>[1] = {}): Promise<T> {
  return parse<T>(await apiResponse(path, init));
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
