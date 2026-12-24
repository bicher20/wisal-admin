'use client';

import { Alert, Button, Form, Input, Spin, Steps, Typography } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { AuthCard } from '@/components/auth-card';
import { Unreachable } from '@/components/unreachable';
import { ApiError, api, errorMessage } from '@/lib/api';
import { safeNext, useMe } from '@/lib/session';

/**
 * Activation obligatoire de la double authentification (TOTP) pour l'équipe :
 * QR code à scanner, code de confirmation, puis codes de secours à conserver.
 */
export function MfaSetup() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get('suite'));
  const qc = useQueryClient();
  const { data: me, isPending, error: meError, refetch } = useMe();
  const unreachable = me === undefined && !!meError;
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Une seule préparation par affichage : chaque appel génère une nouvelle clé côté API, et React StrictMode
  // rejoue les effets en développement (deux clés, l'affichée n'était plus celle attendue → « Code invalide »).
  const setupRequested = useRef(false);
  const busy = useRef(false);

  useEffect(() => {
    if (isPending || unreachable) return;
    if (!me) router.replace(`/connexion?suite=${encodeURIComponent('/securite')}`);
    else if (me.mfaEnabled && !codes) router.replace(next);
  }, [isPending, unreachable, me, codes, next, router]);

  useEffect(() => {
    if (!me || me.mfaEnabled || setup || setupRequested.current) return;
    setupRequested.current = true;
    api<{ secret: string; otpauthUri: string }>('/api/auth/mfa/setup', { method: 'POST' })
      .then(async (r) => setSetup({ secret: r.secret, qr: await QRCode.toDataURL(r.otpauthUri, { margin: 1, width: 220 }) }))
      .catch((e) => setError(e instanceof ApiError ? e.message : errorMessage(e)));
  }, [me, setup]);

  if (unreachable) return <Unreachable error={meError} retry={() => void refetch()} />;
  if (codes)
    return (
      <AuthCard title="Codes de secours">
        <Alert type="warning" showIcon title="Conservez ces codes en lieu sûr" description="Chaque code permet une connexion si vous perdez votre téléphone. Ils ne seront plus affichés." />
        <pre style={{ background: '#f1f5f9', padding: 12, borderRadius: 10, fontSize: 15, lineHeight: 1.8, marginTop: 16 }}>{codes.join('\n')}</pre>
        <Button onClick={() => void navigator.clipboard?.writeText(codes.join('\n'))} block style={{ marginBottom: 8 }}>
          Copier les codes
        </Button>
        <Button type="primary" block onClick={() => router.replace(next)}>
          J’ai noté mes codes, continuer
        </Button>
      </AuthCard>
    );

  return (
    <AuthCard title="Activer la double authentification">
      <Steps
        size="small"
        current={setup ? 1 : 0}
        items={[{ title: 'Scanner' }, { title: 'Confirmer' }, { title: 'Codes de secours' }]}
        style={{ marginBottom: 16 }}
      />
      <Typography.Paragraph type="secondary">
        Obligatoire pour l’équipe Wisal. Installez Google Authenticator, Microsoft Authenticator ou 1Password, puis scannez ce QR code.
      </Typography.Paragraph>
      {!setup && !error && <Spin style={{ display: 'block', margin: '24px auto' }} />}
      {setup && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- image générée localement (data URL) */}
          <img src={setup.qr} alt="QR code à scanner avec l’application d’authentification" width={220} height={220} style={{ display: 'block', margin: '0 auto 8px' }} />
          <Typography.Paragraph type="secondary" style={{ textAlign: 'center', fontSize: 12 }}>
            Ou saisissez la clé : <Typography.Text code copyable>{setup.secret}</Typography.Text>
          </Typography.Paragraph>
          <Form
            layout="vertical"
            onFinish={async (v: { code: string }) => {
              if (busy.current) return; // second clic avant que le bouton ne se grise
              busy.current = true;
              setPending(true);
              setError(null);
              try {
                const r = await api<{ recoveryCodes: string[] }>('/api/auth/mfa/enable', { body: { code: v.code.trim() } });
                await qc.invalidateQueries({ queryKey: ['me'] });
                setCodes(r.recoveryCodes);
              } catch (e) {
                setError(errorMessage(e));
              } finally {
                busy.current = false;
                setPending(false);
              }
            }}
          >
            <Form.Item name="code" label="Code affiché par l’application" rules={[{ required: true, len: 6, message: 'Le code contient 6 chiffres.' }]}>
              <Input size="large" inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
            </Form.Item>
            <Button type="primary" htmlType="submit" block size="large" loading={pending}>
              Activer
            </Button>
          </Form>
        </>
      )}
      {error && <Alert type="error" showIcon title={error} style={{ marginTop: 16 }} />}
    </AuthCard>
  );
}
