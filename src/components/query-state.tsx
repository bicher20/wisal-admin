'use client';

import { Alert, Result, Skeleton } from 'antd';
import { Fragment, useState } from 'react';
import { ApiError, errorMessage } from '@/lib/api';

/**
 * Affiche le chargement, un refus d'accès (403) ou l'erreur de l'API ; sinon le contenu.
 * Une fois le contenu affiché, une relecture en échec ne le retire plus : un formulaire en cours de saisie serait perdu.
 * L'erreur s'affiche alors au-dessus, et le contenu reste au même endroit de l'arbre pour garder son état.
 */
export function QueryState({ isPending, error, children, rows = 6 }: { isPending: boolean; error: unknown; children: React.ReactNode; rows?: number }) {
  const [shown, setShown] = useState(false);
  const loaded = !isPending && !error;
  if (loaded && !shown) setShown(true);
  if (isPending && shown) setShown(false); // autre contenu demandé : on repart de zéro
  if (isPending) return <Skeleton active paragraph={{ rows }} />;
  if (error && !shown) {
    if (error instanceof ApiError && error.status === 403)
      return <Result status="403" title="Accès refusé" subTitle={error.code === 'MFA_REQUIRED' ? error.message : 'Votre rôle ne donne pas accès à cette section. Demandez l’accès à un super admin.'} />;
    return <Alert type="error" showIcon title="Chargement impossible" description={errorMessage(error)} />;
  }
  return (
    <>
      {error ? <Alert type="warning" showIcon style={{ marginBottom: 16 }} title="Contenu peut-être plus à jour" description={`${errorMessage(error)} Votre saisie est conservée.`} /> : null}
      <Fragment key="contenu">{children}</Fragment>
    </>
  );
}

export function isForbidden(e: unknown) {
  return e instanceof ApiError && e.status === 403;
}
