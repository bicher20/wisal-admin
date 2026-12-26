'use client';

import { Button, Result } from 'antd';
import { env } from '@/lib/env';
import { useLogout } from '@/lib/session';

export default function Page() {
  const logout = useLogout();
  return (
    <Result
      status="403"
      title={<h1 className="page-title">Accès réservé à l’équipe Wisal</h1>}
      subTitle="Ce compte n’a pas accès à l’administration. Si vous êtes praticien ou annonceur, utilisez votre espace sur le site."
      extra={[
        <Button key="site" type="primary" href={`${env.NEXT_PUBLIC_SITE_URL}/espace`}>
          Aller sur le site
        </Button>,
        <Button key="out" onClick={() => void logout()}>
          Se déconnecter
        </Button>,
      ]}
    />
  );
}
