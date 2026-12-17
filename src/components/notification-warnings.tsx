'use client';

import { useQuery } from '@tanstack/react-query';
import { Alert } from 'antd';
import Link from 'next/link';
import { api } from '@/lib/api';
import type { SettingsResponse } from './notifications/api';

/**
 * Alerte du tableau de bord : catégorie de notification sans destinataire ou désactivée.
 * Invisible pour les personnes sans droit de gestion des notifications.
 */
export function NotificationWarnings() {
  const q = useQuery({ queryKey: ['team-notif-settings'], retry: false, staleTime: 60_000, queryFn: () => api<SettingsResponse>('/api/admin/team-notifications/settings') });
  const missing = (q.data?.warnings ?? []).filter((w) => w.reason === 'no_recipients');
  if (!missing.length) return null;
  return (
    <Alert
      type="warning"
      showIcon
      style={{ marginBottom: 16 }}
      title="Emails de l’équipe non configurés"
      description={`${missing.map((w) => w.label).join(', ')} : aucun destinataire, aucun email n’est envoyé (les évènements restent dans le centre de notifications).`}
      action={<Link href="/notifications?onglet=reglages">Configurer</Link>}
    />
  );
}
