/**
 * Écriture partie sans réponse sûre : elle est peut-être faite. Ce qui est à l'écran n'est plus fiable et se relit : requêtes
 * (useAction) et tableaux qui lisent eux-mêmes leurs lignes (components/pro-table).
 */
const listeners = new Set<() => void>();
export const onDoubt = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
export const announceDoubt = () => listeners.forEach((fn) => fn());
