'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Spin } from 'antd';
import { useEffect, useState } from 'react';
import { hardRedirect } from '@/lib/navigation';
import { currentUrl, rememberAccount, SESSION_ACCOUNT_KEY, setLeaveHandler, type Me } from '@/lib/session';
import { onSessionEnded } from '@/lib/session-refresh';

const loginUrl = () => `/connexion?suite=${encodeURIComponent(currentUrl())}`;

/**
 * Session finie, déconnexion, ou autre compte (dans cet onglet ou un autre) : l'écran est vidé aussitôt, puis la page est chargée
 * à neuf. Rien du compte précédent ne reste affiché ni en mémoire, réponses encore en route comprises.
 */
export function SessionGuard({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const [next, setNext] = useState<string | null>(null);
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
    const offEnded = onSessionEnded(() => {
      if (!shown) return;
      rememberAccount(null);
      leave(loginUrl());
    });
    const offMe = qc.getQueryCache().subscribe((e) => {
      if (e.type !== 'updated' || e.query.queryKey[0] !== 'me') return;
      const me = e.query.state.data as Me | null | undefined;
      if (me === undefined || me?.id === shown) return;
      if (shown) {
        if (!me) rememberAccount(null);
        leave(me ? currentUrl() : loginUrl());
      }
      shown = me?.id;
    });
    const onStorage = (e: StorageEvent) => {
      if (e.key !== SESSION_ACCOUNT_KEY || !shown || e.newValue === shown) return;
      leave(e.newValue ? currentUrl() : loginUrl());
    };
    // « Retour » peut ressortir de la mémoire du navigateur la page d'avant la déconnexion
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) leave(currentUrl());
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
    qc.clear();
    hardRedirect(next);
  }, [next, qc]);
  return next ? <Spin fullscreen description="Chargement…" /> : children;
}
