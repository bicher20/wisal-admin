'use client';

import { Alert, Button, Form, Input } from 'antd';
import { useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';
import { AuthCard } from '@/components/auth-card';
import { api, ApiError, errorMessage } from '@/lib/api';
import { hardRedirect } from '@/lib/navigation';
import { mfaMissing, LEFT_HERE, OTHERS_OPEN, rememberAccount, safeNext, type Me } from '@/lib/session';

type Step = 'credentials' | 'totp' | 'email_otp';

export function LoginForm() {
  const params = useSearchParams();
  const next = safeNext(params.get('suite'));
  const left = params.toString().split('&');
  const leftHere = left.includes(LEFT_HERE);
  const [step, setStep] = useState<Step>('credentials');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const finish = async () => {
    // Connexion faite, droits illisibles un instant : l'admin s'ouvre sur « Réessayer », le code n'est pas à redemander
    const me = await api<Me>('/api/auth/me').catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 503) return null;
      throw e;
    });
    if (!me) return hardRedirect(next);
    rememberAccount(me.id);
    // Page chargée à neuf : aucune donnée d'un compte précédent n'est réutilisée
    if (me.kind !== 'staff') hardRedirect('/acces-refuse');
    else if (mfaMissing(me)) hardRedirect(`/securite?suite=${encodeURIComponent(next)}`);
    else hardRedirect(next);
  };

  const busy = useRef(false);
  const run = async (fn: () => Promise<void>) => {
    if (busy.current) return; // second clic avant que le bouton ne se grise
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      busy.current = false;
      setPending(false);
    }
  };

  if (step !== 'credentials')
    return (
      <AuthCard title={step === 'totp' ? 'Code de l’application' : 'Code reçu par email'}>
        <p style={{ color: '#475569' }}>
          {step === 'totp'
            ? 'Saisissez le code à 6 chiffres affiché par votre application d’authentification (ou un code de secours).'
            : `Un code à 6 chiffres vient d’être envoyé à ${email}. Il est valable 10 minutes.`}
        </p>
        <Form layout="vertical" onFinish={(v: { code: string }) => run(async () => {
          await api('/api/auth/login/verify', { body: { code: v.code.trim() } });
          await finish();
        })}>
          <Form.Item name="code" label="Code" rules={[{ required: true, message: 'Saisissez le code.' }, { min: 6, message: '6 caractères minimum.' }]}>
            <Input autoFocus inputMode={step === 'totp' ? 'text' : 'numeric'} autoComplete="one-time-code" size="large" maxLength={20} />
          </Form.Item>
          {error && <Alert type="error" title={error} showIcon style={{ marginBottom: 16 }} />}
          <Button type="primary" htmlType="submit" block size="large" loading={pending}>
            Valider
          </Button>
          <Button type="link" block onClick={() => { setStep('credentials'); setError(null); }}>
            Retour
          </Button>
        </Form>
      </AuthCard>
    );

  return (
    <AuthCard title="Connexion de l’équipe">
      {left.includes(OTHERS_OPEN) && <Alert type="warning" showIcon style={{ marginBottom: 16 }} title="Vous êtes déconnecté de ce poste, mais le service était momentanément indisponible : vos autres appareils sont peut-être encore connectés. Reconnectez-vous plus tard et choisissez de nouveau « Déconnecter tous les appareils »." />}
      {leftHere && <Alert type="warning" showIcon style={{ marginBottom: 16 }} title="Vous êtes déconnecté de ce poste. Le service est momentanément indisponible : votre session n’a pas pu être fermée sur le serveur. Si vous craignez un accès, reconnectez-vous plus tard et choisissez « Déconnecter tous les appareils »." />}
      <Form
        layout="vertical"
        onFinish={(v: { email: string; password: string }) =>
          run(async () => {
            setEmail(v.email);
            const r = await api<{ step?: 'totp' | 'email_otp' }>('/api/auth/login', { body: { email: v.email, password: v.password } });
            if (r.step) setStep(r.step);
            else await finish();
          })
        }
      >
        <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Adresse email valide requise.' }]}>
          <Input size="large" autoComplete="email" autoFocus />
        </Form.Item>
        <Form.Item name="password" label="Mot de passe" rules={[{ required: true, message: 'Saisissez votre mot de passe.' }]}>
          <Input.Password size="large" autoComplete="current-password" />
        </Form.Item>
        {error && <Alert type="error" title={error} showIcon style={{ marginBottom: 16 }} />}
        <Button type="primary" htmlType="submit" block size="large" loading={pending}>
          Se connecter
        </Button>
      </Form>
    </AuthCard>
  );
}
