'use client';

import { App } from 'antd';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { explain } from './api';

/**
 * Action d'écriture avec retour visuel : message de succès, message d'erreur de l'API,
 * puis rafraîchissement des listes concernées. `onError` rend vrai quand il a lui-même affiché le refus.
 */
export function useAction<TVars, TRes = unknown>(fn: (v: TVars) => Promise<TRes>, opts: { success?: string | ((r: TRes) => string); invalidate?: QueryKey[]; onSuccess?: (r: TRes, v: TVars) => void; onError?: (e: unknown, v: TVars) => boolean | void } = {}) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, v) => {
      if (opts.success) void message.success(typeof opts.success === 'function' ? opts.success(r) : opts.success);
      for (const k of opts.invalidate ?? []) void qc.invalidateQueries({ queryKey: k });
      opts.onSuccess?.(r, v);
    },
    onError: (e, v) => {
      if (!opts.onError?.(e, v)) void message.error(explain(e));
    },
  });
}

/** Résultat attendu par `onFinish` d'un formulaire : vrai (fermé) si l'écriture a réussi, faux (saisie gardée) si elle est refusée. */
export const saved = (write: Promise<unknown>): Promise<boolean> =>
  write.then(
    () => true,
    () => false,
  );
