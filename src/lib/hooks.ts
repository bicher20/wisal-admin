'use client';

import { App } from 'antd';
import { useRef } from 'react';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { ApiError, explain } from './api';

/**
 * Action d'écriture avec retour visuel : message de succès, message d'erreur de l'API,
 * puis rafraîchissement des listes concernées. `onError` rend vrai quand il a lui-même affiché le refus.
 */
export function useAction<TVars, TRes = unknown>(fn: (v: TVars) => Promise<TRes>, opts: { success?: string | ((r: TRes) => string); invalidate?: QueryKey[]; onSuccess?: (r: TRes, v: TVars) => void; onError?: (e: unknown, v: TVars) => boolean | void; /** Décision ou publication : un second clic pendant l'envoi est ignoré (le bouton ne se grise qu'à l'affichage suivant). */ once?: boolean } = {}) {
  const running = useRef<Promise<TRes> | null>(null);
  const { message } = App.useApp();
  const qc = useQueryClient();
  const action = useMutation({
    mutationFn: fn,
    onSuccess: (r, v) => {
      if (opts.success) void message.success(typeof opts.success === 'function' ? opts.success(r) : opts.success);
      for (const k of opts.invalidate ?? []) void qc.invalidateQueries({ queryKey: k });
      opts.onSuccess?.(r, v);
    },
    onError: (e, v) => {
      // Enregistré en partie : ce qui l'est doit se voir à l'écran sans attendre une relance
      if (e instanceof ApiError && e.code === 'PARTIAL') for (const k of opts.invalidate ?? []) void qc.invalidateQueries({ queryKey: k });
      if (!opts.onError?.(e, v)) void message.error(explain(e));
    },
  });
  if (!opts.once) return action;
  const start = (v: TVars) => (running.current ??= action.mutateAsync(v).finally(() => (running.current = null)));
  return { ...action, mutateAsync: start, mutate: (v: TVars) => void start(v).catch(() => undefined) } as typeof action;
}

/** Donnée indispensable à un envoi : sans elle, rien ne part (un formulaire vide effacerait le contenu enregistré). */
export function loaded<T>(data: T | null | undefined): T {
  if (data === undefined || data === null) throw new ApiError(0, 'NOT_LOADED', 'Rien n’a été envoyé : le contenu n’est pas chargé. Rechargez la page.');
  return data;
}

/** Écritures successives : si l'une échoue après d'autres, le message dit ce qui est enregistré, jamais « échec » tout court. */
export async function inOrder(steps: (() => Promise<unknown>)[]): Promise<void> {
  for (const [done, step] of steps.entries()) {
    try {
      await step();
    } catch (e) {
      if (!done) throw e;
      throw new ApiError(e instanceof ApiError ? e.status : 0, 'PARTIAL', `Enregistrement partiel : ${done} modification(s) sur ${steps.length} enregistrée(s), les suivantes non. ${explain(e)}`);
    }
  }
}

/** Seconde étape d'une action dont la première est déjà enregistrée : `savedText` dit ce qui l'est. Un conflit garde son code et porte `saved`. */
export async function thenStep<T>(savedText: string, step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (e) {
    if (e instanceof ApiError && e.code === 'PAGE_CHANGED') throw new ApiError(e.status, e.code, `${savedText} ${e.message}`, { ...(e.details as object | undefined), saved: true });
    throw new ApiError(e instanceof ApiError ? e.status : 0, 'PARTIAL', `${savedText} ${explain(e)}`);
  }
}

/** Résultat attendu par `onFinish` d'un formulaire : vrai (fermé) si l'écriture a réussi, faux (saisie gardée) si elle est refusée. */
export const saved = (write: Promise<unknown>): Promise<boolean> =>
  write.then(
    () => true,
    () => false,
  );
