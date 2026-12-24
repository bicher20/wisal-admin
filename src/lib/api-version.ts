import { api, apiWithNewFields } from './api';

/** Écriture qui porte la version lue (`updatedAt`, `revision`) : l'API refuse (409) si elle a changé depuis. Sans version, ou API d'avant : envoi simple. */
export const apiWithVersion = <T>(path: string, init: { method?: string; body: Record<string, unknown> }, version: { updatedAt?: string; revision?: number }): Promise<T> => {
  const known = Object.fromEntries(Object.entries(version).filter(([, v]) => v !== undefined));
  const names = Object.keys(known);
  return names.length ? apiWithNewFields<T>(path, { ...init, body: { ...init.body, ...known } }, names) : api<T>(path, init);
};
