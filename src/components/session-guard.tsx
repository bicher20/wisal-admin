'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Spin } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { hardRedirect } from '@/lib/navigation';
import { clearDrafts, keepDraftsOf, storeDrafts } from '@/lib/form-drafts';
import { currentUrl, forgetAccount, SESSION_ACCOUNT_KEY, SESSION_EXPIRED, setLeaveHandler, type Me } from '@/lib/session';
import { onSessionEnded } from '@/lib/session-refresh';

const loginUrl = () => `/connexion?suite=${encodeURIComponent(currentUrl())}`;

/**
 * Session finie, déconnexion, ou autre compte (dans cet onglet ou un autre) : l'écran est vidé aussitôt, puis la page est chargée
 * à neuf. Rien du compte précédent ne reste affiché ni en mémoire, réponses encore en route comprises. Session expirée seulement :
 * les saisies en cours sont gardées pour la même personne (lib/form-drafts).
 */
export function SessionGuard({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const [next, setNext] = useState<string | null>(null);
  const emptied = useRef(false);
  useEffect(() => {
    /** Compte affiché par cet onglet. */
    let shown = qc.getQueryData<Me | null>(['me'])?.id;
    let leaving = false;
    const leave = (url: string) => {
      if (leaving) return;
      leaving = true;
      setNext(url);
    };
    setLeaveHandler(leave);
    const expired = () => {
      if (!leaving) storeDrafts();
      forgetAccount(true);
      leave(loginUrl());
    };
    const offEnded = onSessionEnded(() => {
      if (shown) expired();
    });
    const offMe = qc.getQueryCache().subscribe((e) => {
      if (e.type !== 'updated' || e.query.queryKey[0] !== 'me') return;
      const me = e.query.state.data as Me | null | undefined;
      if (me === undefined || me?.id === shown) return;
      const before = shown;
      shown = me?.id;
      if (!before) return;
      if (!me) return expired();
      clearDrafts();
      leave(currentUrl());
    });
    /** Personne à l'écran (page de connexion) : des saisies peuvent y attendre leur auteur, et lui seul. */
    const waiting = (current: string | null) => {
      if (current === SESSION_EXPIRED) return;
      if (current) keepDraftsOf(current);
      else clearDrafts();
    };
    try {
      if (!shown) waiting(localStorage.getItem(SESSION_ACCOUNT_KEY));
    } catch {
      // stockage refusé : rien n'y est gardé
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key !== SESSION_ACCOUNT_KEY || e.newValue === shown) return;
      if (!shown) return waiting(e.newValue);
      if (e.newValue === SESSION_EXPIRED) storeDrafts();
      else clearDrafts();
      leave(e.newValue && e.newValue !== SESSION_EXPIRED ? currentUrl() : loginUrl());
    };
    // « Retour » peut ressortir de la mémoire du navigateur la page d'avant la déconnexion
    const onPageShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      leave(currentUrl());
      // Déjà vidée avant de partir : elle resterait sur « Chargement… »
      if (emptied.current) hardRedirect(currentUrl());
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      setLeaveHandler(null);
      offEnded();
      offMe();
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [qc]);
  // Après l'affichage vide : les formulaires sont retirés, leur « Quitter la page ? » ne retient plus personne
  useEffect(() => {
    if (!next) return;
    emptied.current = true;
    qc.clear();
    hardRedirect(next);
  }, [next, qc]);
  return next ? <Spin fullscreen description="Chargement…" /> : children;
}
