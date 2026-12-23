'use client';

import { useRef } from 'react';
import { ApiError } from './api';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Champs de `after` qui diffèrent de `before` : seuls envoyés, pour ne pas écraser ce que d'autres ont changé entre-temps. */
export function changedFields<T extends object>(before: Partial<T>, after: T): Partial<T> {
  return Object.fromEntries(Object.entries(after).filter(([k, v]) => !same(v, before[k as keyof T]))) as Partial<T>;
}

/** Même champ changé par quelqu'un d'autre depuis l'ouverture : `seen` = état à retenir si la personne enregistre de nouveau. */
export class ChangedElsewhere<T extends object> extends ApiError {
  constructor(
    labels: string[],
    public readonly seen: T,
  ) {
    super(409, 'CHANGED_ELSEWHERE', `Rien n’a été enregistré : quelqu’un d’autre a modifié ${labels.map((l) => `« ${l} »`).join(', ')} depuis l’ouverture. Enregistrez de nouveau pour garder vos valeurs, ou annulez pour voir les siennes.`);
  }
}

/**
 * Modification d'une fiche ouverte dans une fenêtre : `opened` à l'ouverture, `now` relu juste avant l'envoi, `after` saisi.
 * Rend les champs changés et la fiche complète à jour (`merged`, pour une API qui exige tout le corps), ou null sans changement.
 */
export function mergeChanges<T extends object>(opened: T, now: T, after: T, labels: Partial<Record<keyof T, string>>): { changes: Partial<T>; merged: T } | null {
  const changes = changedFields(opened, after);
  const keys = Object.keys(changes) as (keyof T)[];
  if (!keys.length) return null;
  const clash = keys.filter((k) => !same(now[k], opened[k]) && !same(now[k], after[k]));
  if (clash.length) throw new ChangedElsewhere(clash.map((k) => labels[k] ?? String(k)), { ...opened, ...Object.fromEntries(clash.map((k) => [k, now[k]])) });
  return { changes, merged: { ...now, ...changes } };
}

/** Fiche encore présente dans la liste relue, ou un refus clair. */
export function stillThere<T extends { id: string }>(items: T[], id: string): T {
  const found = items.find((x) => x.id === id);
  if (!found) throw new ApiError(404, 'NOT_FOUND', 'Rien n’a été enregistré : cet élément a été supprimé entre-temps.');
  return found;
}

/**
 * Liste derrière une fenêtre de modification : après un conflit (ou un élément supprimé entre-temps), elle montre un état
 * dépassé. Elle est relue à la fermeture, pas avant : la fenêtre et la saisie restent en place.
 */
export function useOutdatedList(reload: () => void) {
  const outdated = useRef(false);
  return {
    note: (e: unknown) => {
      if (e instanceof ApiError && (e.code === 'CHANGED_ELSEWHERE' || e.code === 'NOT_FOUND')) outdated.current = true;
    },
    closed: () => {
      if (outdated.current) reload();
      outdated.current = false;
    },
  };
}
