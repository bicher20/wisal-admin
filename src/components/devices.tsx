'use client';

import { useQuery } from '@tanstack/react-query';
import { Modal, Popconfirm, Table, Tag, Typography } from 'antd';
import { QueryState } from '@/components/query-state';
import { api, ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { saved, useAction } from '@/lib/hooks';

type Session = { id: string; userAgent: string | null; ip: string | null; createdAt: string; lastUsedAt: string; current: boolean };

const BROWSERS: [RegExp, string][] = [[/Edg(e|A|iOS)?\//, 'Edge'], [/OPR\//, 'Opera'], [/Firefox\/|FxiOS\//, 'Firefox'], [/Chrome\/|CriOS\//, 'Chrome'], [/Safari\//, 'Safari']];
const SYSTEMS: [RegExp, string][] = [[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac OS X|Macintosh/, 'Mac'], [/Linux/, 'Linux']];
/** « Chrome sur Windows » : ce que le navigateur dit de lui-même, sans garantie. */
function deviceName(ua: string | null): string {
  const find = (list: [RegExp, string][]) => list.find(([re]) => re.test(ua ?? ''))?.[1];
  const [browser, system] = [find(BROWSERS), find(SYSTEMS)];
  return browser && system ? `${browser} sur ${system}` : (browser ?? system ?? 'Appareil inconnu');
}

/** Sessions ouvertes du compte connecté ; chacune se ferme seule, sauf celle de ce poste (« Se déconnecter »). */
export function DevicesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const q = useQuery({ queryKey: ['my-sessions'], enabled: open, staleTime: 0, retry: false, queryFn: async () => (await api<{ items: Session[] }>('/api/account/sessions')).items });
  const close = useAction((id: string) => api(`/api/account/sessions/${id}`, { method: 'DELETE' }), {
    success: 'Appareil déconnecté',
    invalidate: [['my-sessions']],
    onError: (e) => {
      if (e instanceof ApiError && e.status === 404) void q.refetch();
    },
  });
  return (
    <Modal open={open} onCancel={onClose} footer={null} width={720} title="Mes appareils connectés" destroyOnHidden>
      <Typography.Paragraph type="secondary">Un appareil que vous ne reconnaissez pas ? Déconnectez-le, puis prévenez un super admin.</Typography.Paragraph>
      <QueryState isPending={q.isPending} error={q.error} rows={3}>
        <Table<Session>
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={q.data ?? []}
          columns={[
            { title: 'Appareil', render: (_, s) => <><span>{deviceName(s.userAgent)}</span>{s.current && <Tag color="success" style={{ marginInlineStart: 8 }}>Ce poste</Tag>}</> },
            { title: 'Adresse IP', dataIndex: 'ip', render: (_, s) => s.ip ?? '—' },
            { title: 'Connecté le', dataIndex: 'createdAt', render: (_, s) => fmtDateTime(s.createdAt) },
            { title: 'Dernière activité', dataIndex: 'lastUsedAt', render: (_, s) => fmtDateTime(s.lastUsedAt) },
            {
              title: '',
              align: 'end',
              render: (_, s) =>
                !s.current && (
                  <Popconfirm title="Déconnecter cet appareil ?" okText="Déconnecter" cancelText="Annuler" onConfirm={() => saved(close.mutateAsync(s.id))}>
                    <a>Déconnecter</a>
                  </Popconfirm>
                ),
            },
          ]}
        />
      </QueryState>
    </Modal>
  );
}
