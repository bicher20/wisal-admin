'use client';

import { Alert, Result, Skeleton } from 'antd';
import { ApiError, errorMessage } from '@/lib/api';

/** Affiche le chargement, un refus d'accès (403) ou l'erreur de l'API ; sinon le contenu. */
export function QueryState({ isPending, error, children, rows = 6 }: { isPending: boolean; error: unknown; children: React.ReactNode; rows?: number }) {
  if (isPending) return <Skeleton active paragraph={{ rows }} />;
  if (error instanceof ApiError && error.status === 403)
    return <Result status="403" title="Accès refusé" subTitle={error.code === 'MFA_REQUIRED' ? error.message : 'Votre rôle ne donne pas accès à cette section. Demandez l’accès à un super admin.'} />;
  if (error) return <Alert type="error" showIcon title="Chargement impossible" description={errorMessage(error)} />;
  return <>{children}</>;
}

export function isForbidden(e: unknown) {
  return e instanceof ApiError && e.status === 403;
}
