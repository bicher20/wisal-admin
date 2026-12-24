'use client';

import { App } from 'antd';
import { useRef } from 'react';
import { useMutation, useQueryClient, type QueryKey, type UseMutationResult } from '@tanstack/react-query';
import { AlreadyDone, ApiError, explain } from './api';
import { announceDoubt } from './doubt';

/**
 * Ce qui rend deux écritures identiques : leurs valeurs. `form` : saisie d'un formulaire (`edit()`, qui porte sa signature).
 * `key` nul : un fichier, ou une valeur qui se contient elle-même, ne se compare pas ; l'envoi part toujours.
 */
function signatureOf(v: unknown): { key: string | null; form: boolean } {
  let form = false;
  let file = false;
  const compared = (_k: string, x: unknown) => {
    if (x instanceof Blob || x instanceof FormData) file = true;
    if (typeof x !== 'function') return x;
    const { signature } = x as { signature?: string };
    if (signature !== undefined) form = true;
    return signature ?? 'fonction';
  };
  try {
    const key = JSON.stringify(v, compared);
    return { key: file ? null : (key ?? ''), form };
  } catch {
    return { key: null, form };
  }
}

/** Résultat d'une action, et s'il s'agit de la première réponse rejouée par l'API au lieu d'une nouvelle écriture. */
type Outcome<T> = { result: T; replayed: boolean };

/**
 * Action d'écriture avec retour visuel : message de succès, message d'erreur de l'API,
 * puis rafraîchissement des listes concernées. Une même écriture n'est jamais envoyée deux fois en même temps (double clic,
 * touche Entrée répétée) : la seconde demande suit la première. Deux lignes différentes partent toutes les deux.
 * `onError` rend vrai quand il a lui-même affiché le refus.
 */
export function useAction<TVars, TRes = unknown>(fn: (v: TVars) => Promise<TRes>, opts: { success?: string | ((r: TRes) => string); invalidate?: QueryKey[]; onSuccess?: (r: TRes, v: TVars) => void; onError?: (e: unknown, v: TVars) => boolean | void } = {}) {
  const running = useRef(new Map<string, Promise<TRes>>());
  const { message } = App.useApp();
  const qc = useQueryClient();
  const action = useMutation({
    mutationFn: (v: TVars): Promise<Outcome<TRes>> =>
      fn(v).then(
        (result) => ({ result, replayed: false }),
        (e: unknown) => {
          if (e instanceof AlreadyDone) return { result: e.body as TRes, replayed: true };
          throw e;
        },
      ),
    // Hors ligne : échoue tout de suite, au lieu de partir seul plus tard
    networkMode: 'always',
    onSuccess: ({ result: r, replayed }, v) => {
      if (replayed) {
        // La première réponse peut être dépassée (solde) : l'écran se relit, et rien n'est annoncé comme ajouté
        void message.info(new AlreadyDone(r).message, 10);
        void qc.invalidateQueries();
        announceDoubt();
      } else if (opts.success) void message.success(typeof opts.success === 'function' ? opts.success(r) : opts.success);
      for (const k of opts.invalidate ?? []) void qc.invalidateQueries({ queryKey: k });
      opts.onSuccess?.(r, v);
    },
    onError: (e, v) => {
      // Enregistré en partie : ce qui l'est doit se voir à l'écran sans attendre une relance
      if (e instanceof ApiError && e.code === 'PARTIAL') for (const k of opts.invalidate ?? []) void qc.invalidateQueries({ queryKey: k });
      // Peut-être fait : tout ce qui est à l'écran se relit, et le message reste assez longtemps pour être lu
      const doubt = e instanceof ApiError && (e.code === 'NO_ANSWER' || (e.details as { doubt?: boolean } | undefined)?.doubt === true);
      if (doubt) {
        void qc.invalidateQueries();
        announceDoubt();
      }
      if (!opts.onError?.(e, v)) void message.error(explain(e), doubt ? 10 : undefined);
    },
  });
  const start = (v: TVars): Promise<TRes> => {
    const { key, form } = signatureOf(v);
    const same = key === null ? undefined : running.current.get(key);
    if (same) return same;
    if (form && running.current.size) {
      void message.info('Enregistrement en cours : votre dernière saisie n’est pas encore envoyée. Enregistrez de nouveau dans un instant.');
      return Promise.reject(new ApiError(409, 'BUSY', 'Enregistrement en cours.'));
    }
    const sent = action.mutateAsync(v).then((o) => o.result);
    if (key === null) return sent;
    const done = sent.finally(() => running.current.delete(key));
    running.current.set(key, done);
    return done;
  };
  return { ...action, data: action.data?.result, mutateAsync: start, mutate: (v: TVars) => void start(v).catch(() => undefined) } as unknown as UseMutationResult<TRes, Error, TVars>;
}

/** Donnée indispensable à un envoi : sans elle, rien ne part (un formulaire vide effacerait le contenu enregistré). */
export function loaded<T>(data: T | null | undefined): T {
  if (data === undefined || data === null) throw new ApiError(0, 'NOT_LOADED', 'Rien n’a été envoyé : le contenu n’est pas chargé. Rechargez la page.');
  return data;
}

const isDoubt = (e: unknown) => e instanceof ApiError && e.code === 'NO_ANSWER';

/** Écritures successives : si l'une échoue après d'autres, le message dit ce qui est enregistré, jamais « échec » tout court. */
export async function inOrder(steps: (() => Promise<unknown>)[]): Promise<void> {
  for (const [done, step] of steps.entries()) {
    try {
      await step();
    } catch (e) {
      if (e instanceof AlreadyDone) continue;
      if (!done) throw e;
      const doubt = isDoubt(e);
      throw new ApiError(e instanceof ApiError ? e.status : 0, 'PARTIAL', `Enregistrement partiel : ${done} modification(s) sur ${steps.length} enregistrée(s)${doubt ? '. Pour la suivante : ' : ', les suivantes non. '}${explain(e)}`, doubt ? { doubt } : undefined);
    }
  }
}

/** Seconde étape d'une action dont la première est déjà enregistrée : `savedText` dit ce qui l'est. Un conflit garde son code et porte `saved`. */
export async function thenStep<T>(savedText: string, step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (e) {
    if (e instanceof AlreadyDone) return e.body as T;
    if (e instanceof ApiError && e.code === 'PAGE_CHANGED') throw new ApiError(e.status, e.code, `${savedText} ${e.message}`, { ...(e.details as object | undefined), saved: true });
    throw new ApiError(e instanceof ApiError ? e.status : 0, 'PARTIAL', `${isDoubt(e) ? savedText.replace(' non ', ' peut-être non ') : savedText} ${explain(e)}`, isDoubt(e) ? { doubt: true } : undefined);
  }
}

/** Résultat attendu par `onFinish` d'un formulaire : vrai (fermé) si l'écriture a réussi, faux (saisie gardée) si elle est refusée. */
export const saved = (write: Promise<unknown>): Promise<boolean> =>
  write.then(
    () => true,
    () => false,
  );
