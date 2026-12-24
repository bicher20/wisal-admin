import dayjs, { isDayjs } from 'dayjs';
import { at, leaves, pathKey, put, same } from './fields';
import { safeNext } from './session-url';

/**
 * Saisies en cours au moment où la session expire : gardées dans l'onglet (sessionStorage), par compte et par formulaire, et
 * proposées au retour de la même personne. Effacées à la déconnexion voulue, pour un autre compte, et après une journée : elles
 * peuvent contenir des données personnelles. Elles ne sont écrites qu'à la fin de session, jamais pendant la frappe. Seuls les
 * champs tapés sont gardés, avec leur valeur de départ : le reste de la fiche (membres et leurs e-mails…) n'est jamais écrit.
 */
type Values = Record<string, unknown>;
/** `base` : le formulaire avant la saisie ; ce qui en diffère a été tapé. */
export type Capture = { id: string; values: Values; base: Values; label: string; /** Champs qui ne se séparent pas (position) : tous gardés dès que l'un est tapé. */ together?: string[][] };
export type StoredDraft = Omit<Capture, 'id' | 'together'> & { url: string; at: number };
const PREFIX = 'wisal-admin:saisie:';
const TTL = 24 * 3600_000;

/** Jamais gardés, quel que soit le formulaire. « code » seul est permis : c'est celui d'un code promo. */
const SECRET = /pass(word|e)?$|motdepasse|secret|token|jeton|otp|recovery/i;
const DATE = '\u0000date:';

/** Copie à garder : sans secret ni fichier, dates comprises. */
export function freeze(v: unknown): unknown {
  if (isDayjs(v) || v instanceof Date) return DATE + v.toISOString();
  if (typeof v === 'function' || v instanceof Blob) return undefined;
  if (Array.isArray(v)) return v.map((x) => freeze(x) ?? null);
  if (typeof v !== 'object' || v === null) return v;
  return Object.fromEntries(Object.entries(v).flatMap(([k, x]) => (SECRET.test(k) || x instanceof Blob ? [] : [[k, freeze(x)]])));
}
export function thaw(v: unknown): unknown {
  if (typeof v === 'string' && v.startsWith(DATE)) return dayjs(v.slice(DATE.length));
  if (Array.isArray(v)) return v.map(thaw);
  if (typeof v !== 'object' || v === null) return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, thaw(x)]));
}

let account: string | null = null;
const captures = new Set<() => Capture[]>();
const listeners = new Set<() => void>();
let version = 0;
const changed = () => {
  version++;
  listeners.forEach((fn) => fn());
};
export const subscribeDrafts = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
export const draftsVersion = () => version;

/** Formulaire à l'écran : `capture` rend ce qui y est tapé, au moment de la fin de session. Rend le désabonnement. */
export function registerCapture(capture: () => Capture[]): () => void {
  captures.add(capture);
  return () => void captures.delete(capture);
}

const keyOf = (id: string) => `${PREFIX}${account}:${window.location.pathname}:${id}`;
const keys = () => {
  try {
    return Object.keys(sessionStorage).filter((k) => k.startsWith(PREFIX));
  } catch {
    return []; // stockage refusé (navigation privée stricte) : rien n'est gardé
  }
};
export function clearDrafts() {
  for (const k of keys()) sessionStorage.removeItem(k);
  changed();
}
/** Compte connecté : les saisies de tout autre compte sont effacées de cet onglet. */
export function setDraftAccount(id: string) {
  account = id;
  keepDraftsOf(id);
}
/** Une personne vient de se connecter, peut-être dans un autre onglet : seules ses saisies restent dans celui-ci. */
export function keepDraftsOf(id: string) {
  const others = keys().filter((k) => !k.startsWith(`${PREFIX}${id}:`));
  for (const k of others) sessionStorage.removeItem(k);
  changed();
}
/** Champs tapés seulement, avec leur valeur de départ. */
function typedOnly(values: unknown, base: unknown, together: string[][]): { values: Values; base: Values } | null {
  const typed = leaves(base, values).filter((p) => p.length && !same(at(base, p), at(values, p)));
  if (!typed.length) return null;
  const out = { values: {} as Values, base: {} as Values };
  const linked = together.filter((g) => typed.some((p) => g.includes(pathKey(p)))).flat().map((k) => k.split('.'));
  for (const p of [...typed, ...linked]) {
    put(out.values, p, at(values, p));
    put(out.base, p, at(base, p));
  }
  return out;
}
/** Page à rouvrir : sans les paramètres qui nomment quelqu'un (l'identifiant suffit à la retrouver). */
function pageUrl(): string {
  const url = new URL(window.location.href);
  for (const k of ['email', 'nom', 'q']) url.searchParams.delete(k);
  return safeNext(url.pathname + url.search);
}
/** Session expirée : garde ce qui a été tapé dans les formulaires à l'écran. */
export function storeDrafts() {
  if (!account) return;
  for (const capture of captures) {
    for (const { id, values, base, label, together = [] } of capture()) {
      const typed = typedOnly(freeze(values), freeze(base), together);
      if (!typed) continue;
      try {
        sessionStorage.setItem(keyOf(id), JSON.stringify({ ...typed, label, url: pageUrl(), at: Date.now() } satisfies StoredDraft));
      } catch {
        // stockage plein ou refusé : cette saisie est perdue, les autres sont tentées
      }
    }
  }
}
function parse(key: string): StoredDraft | null {
  try {
    const d = JSON.parse(sessionStorage.getItem(key) ?? 'null') as StoredDraft | null;
    if (d && Date.now() - d.at < TTL) return d;
  } catch {
    // illisible : effacée
  }
  sessionStorage.removeItem(key);
  return null;
}
export const readDraft = (id: string): StoredDraft | null => (account && keys().includes(keyOf(id)) ? parse(keyOf(id)) : null);
export const hasDraft = (id: string): boolean => !!account && keys().includes(keyOf(id));
/** Saisie reprise, écartée, ou remplacée par un enregistrement réussi : elle n'est plus proposée. */
export function removeDraft(id: string) {
  removeDraftKey(keyOf(id));
}
export function removeDraftKey(key: string) {
  if (!keys().includes(key)) return;
  sessionStorage.removeItem(key);
  changed();
}
export const listDrafts = (): { key: string; draft: StoredDraft }[] => (account ? keys() : []).flatMap((key) => {
  const draft = parse(key);
  return draft ? [{ key, draft }] : [];
});

/** Nom de ce qui est à l'écran : fenêtre ou tiroir ouvert, sinon la page. */
export function screenLabel(): string {
  const titles = [...document.querySelectorAll('.ant-modal-title, .ant-drawer-title')].map((e) => e.textContent?.trim()).filter(Boolean);
  return titles.at(-1) ?? document.querySelector('.ant-page-header-heading-title, h1')?.textContent?.trim() ?? 'Formulaire';
}
