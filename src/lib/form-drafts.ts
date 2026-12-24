import dayjs, { isDayjs } from 'dayjs';
import { safeNext } from './session-url';

/**
 * Saisies en cours au moment où la session expire : gardées dans l'onglet (sessionStorage), par compte et par formulaire, et
 * proposées au retour de la même personne. Effacées à la déconnexion voulue, pour un autre compte, et après une journée : elles
 * peuvent contenir des données personnelles. Elles ne sont écrites qu'à la fin de session, jamais pendant la frappe.
 */
type Values = Record<string, unknown>;
/** `base` : le formulaire avant la saisie ; ce qui en diffère a été tapé. */
export type Capture = { id: string; values: Values; base: Values; label: string };
export type StoredDraft = Omit<Capture, 'id'> & { url: string; at: number };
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
  const others = keys().filter((k) => !k.startsWith(`${PREFIX}${id}:`));
  for (const k of others) sessionStorage.removeItem(k);
  changed();
}
/** Session expirée : garde ce qui a été tapé dans les formulaires à l'écran. */
export function storeDrafts() {
  if (!account) return;
  for (const capture of captures) {
    for (const { id, values, base, label } of capture()) {
      const v = freeze(values);
      const b = freeze(base);
      if (JSON.stringify(v) === JSON.stringify(b)) continue;
      try {
        sessionStorage.setItem(keyOf(id), JSON.stringify({ values: v as Values, base: b as Values, label, url: safeNext(window.location.pathname + window.location.search), at: Date.now() } satisfies StoredDraft));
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
