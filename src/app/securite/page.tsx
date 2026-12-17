import { Suspense } from 'react';
import { MfaSetup } from './mfa-setup';

export const metadata = { title: 'Double authentification' };

export default function Page() {
  return (
    <Suspense>
      <MfaSetup />
    </Suspense>
  );
}
