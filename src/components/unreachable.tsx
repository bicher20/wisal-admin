'use client';

import { Button, Result } from 'antd';
import { errorMessage } from '@/lib/api';

/** « Moi » n'a pas pu être lu : une panne n'est pas une déconnexion, la page de connexion n'y changerait rien. */
export function Unreachable({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <Result
      status="warning"
      title="Votre session n’a pas pu être vérifiée"
      subTitle={errorMessage(error)}
      extra={
        <Button type="primary" onClick={retry}>
          Réessayer
        </Button>
      }
    />
  );
}
