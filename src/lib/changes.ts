'use client';

import { useRef, useState } from 'react';
import { ApiError } from './api';
import { at, same as sameField } from './fields';

export const NOTHING = 'Aucune modification à enregistrer';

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
    next = 'Enregistrez de nouveau pour garder vos valeurs, ou annulez pour voir les siennes.',
  ) {
    super(409, 'CHANGED_ELSEWHERE', `Rien n’a été enregistré : quelqu’un d’autre a modifié ${labels.map((l) => `« ${l} »`).join(', ')} depuis l’ouverture. ${next}`);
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

/**
 * Fenêtre de modification d'un élément que l'API reçoit en entier (étape, rôle, ville…) : `merge` le relit juste avant l'envoi et
 * n'y pose que les champs changés ici ; le même champ changé par quelqu'un d'autre est nommé, et rien ne part. Un second
 * enregistrement garde la valeur saisie. `initial` absent : création, rien à relire.
 */
export function useWholeEdit<T extends object>(initial: T | undefined, labels: Partial<Record<keyof T, string>>, reload: () => void) {
  const [seen, setSeen] = useState(initial);
  const outdated = useOutdatedList(reload);
  return {
    merge: async (after: T, read: () => Promise<T>) => (seen ? mergeChanges(seen, await read(), after, labels) : { changes: after as Partial<T>, merged: after }),
    onError: (e: unknown) => {
      outdated.note(e);
      if (e instanceof ChangedElsewhere) setSeen(e.seen as T);
    },
    onOpenChange: (open: boolean) => {
      if (open) setSeen(initial);
      else outdated.closed();
    },
  };
}

/** Noms des champs qui diffèrent entre la version affichée et celle relue juste avant de publier. */
export const differences = (shown: object, now: object, labels: Record<string, string>): string[] => Object.keys(labels).filter((k) => !sameField(at(shown, [k]), at(now, [k]))).map((k) => labels[k]!);

/**
 * Publier depuis une fenêtre : la fiche relue doit être celle ouverte. Sinon le texte d'un collègue, jamais vu, partirait en ligne
 * avec le statut. La fenêtre est à rouvrir (CHANGED_ELSEWHERE : la liste derrière est relue à sa fermeture).
 */
export function refuseUnseen(opened: object, now: object, labels: Record<string, string>): void {
  const names = differences(opened, now, labels);
  if (names.length) throw new ApiError(409, 'CHANGED_ELSEWHERE', `Rien n’a été publié : quelqu’un d’autre a modifié ${names.map((l) => `« ${l} »`).join(', ')} depuis l’ouverture. Fermez cette fenêtre puis rouvrez-la pour relire avant de publier.`);
}
