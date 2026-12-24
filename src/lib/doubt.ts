/**
 * Écriture partie sans réponse sûre : elle est peut-être faite. Ce qui est à l'écran n'est plus fiable et se relit : requêtes
 * (useAction) et tableaux qui lisent eux-mêmes leurs lignes (components/pro-table).
 */
const listeners = new Set<() => void>();
export const onDoubt = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
/** Réponse rejouée par l'API (même clé d'envoi) : l'écriture avait déjà été faite, rien n'a été ajouté cette fois. `body` : réponse lue. */
const replays = new Set<(body: unknown) => void>();
export const onReplay = (fn: (body: unknown) => void) => {
  replays.add(fn);
  return () => void replays.delete(fn);
};
export const announceReplay = (body: unknown) => replays.forEach((fn) => fn(body));

export const announceDoubt = () => listeners.forEach((fn) => fn());
