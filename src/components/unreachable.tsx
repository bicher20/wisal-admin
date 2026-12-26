'use client';

import { Button, Result } from 'antd';
import { ApiError, errorMessage } from '@/lib/api';

/** « Moi » n'a pas pu être lu : une panne n'est pas une déconnexion, la page de connexion n'y changerait rien. */
export function Unreachable({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <Result
      status="warning"
      title={<h1 className="page-title">{error instanceof ApiError && error.status === 503 ? 'Vos droits n’ont pas pu être lus' : 'Votre session n’a pas pu être vérifiée'}</h1>}
      subTitle={errorMessage(error)}
      extra={
        <Button type="primary" onClick={retry}>
          Réessayer
        </Button>
      }
    />
  );
}
