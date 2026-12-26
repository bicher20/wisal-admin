'use client';

import type { ActionType } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { Button, Segmented, Space, Tag } from 'antd';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { REPORT_REASONS } from '@/lib/labels';

type Report = { id: string; targetType: string; targetId: string; reporterId: string | null; reason: string; details: string | null; status: 'open' | 'resolved' | 'dismissed'; createdAt: string };
const STATUS = { open: 'Ouverts', resolved: 'Traités', dismissed: 'Classés sans suite' } as const;

/** Signalements des visiteurs : vérifier l'annonce, puis traiter ou classer. */
export default function Reports() {
  const ref = useRef<ActionType>(null);
  const [status, setStatus] = useState<keyof typeof STATUS>('open');
  const decide = useAction((v: { id: string; status: 'resolved' | 'dismissed' }) => api(`/api/admin/moderation/reports/${v.id}`, { body: { status: v.status } }), {
    success: 'Signalement mis à jour',
    invalidate: [['overview']],
    onSuccess: () => ref.current?.reload(),
  });
  return (
    <PageContainer title="Signalements">
      <ProTable<Report>
        actionRef={ref}
        rowKey="id"
        search={false}
        options={{ reload: true, density: false, setting: false }}
        params={{ status }}
        toolBarRender={() => [<Segmented key="s" value={status} onChange={(v) => setStatus(v as typeof status)} options={Object.entries(STATUS).map(([value, label]) => ({ value, label }))} />]}
        request={async () => ({ data: (await api<{ items: Report[] }>('/api/admin/moderation/reports', { query: { status } })).items, success: true })}
        pagination={{ pageSize: 20 }}
        columns={[
          { title: 'Motif', dataIndex: 'reason', render: (_, r) => <Tag color={r.reason === 'fraud' ? 'error' : 'default'}>{REPORT_REASONS[r.reason] ?? r.reason}</Tag> },
          { title: 'Précisions', dataIndex: 'details', ellipsis: true },
          {
            title: 'Élément signalé',
            dataIndex: 'targetId',
            render: (_, r) => (r.targetType === 'listing' ? <Link href={`/moderation/annonces?id=${r.targetId}`}>Annonce {r.targetId.slice(0, 8)}</Link> : `${r.targetType} ${r.targetId.slice(0, 8)}`),
          },
          { title: 'Auteur', dataIndex: 'reporterId', render: (_, r) => (r.reporterId ? 'Compte inscrit' : 'Visiteur') },
          { title: 'Reçu le', dataIndex: 'createdAt', render: (_, r) => fmtDateTime(r.createdAt), width: 150 },
          {
            title: '',
            valueType: 'option',
            width: 230,
            render: (_, r) =>
              r.status === 'open'
                ? [
                    <Space key="a">
                      <Button size="small" type="primary" onClick={() => decide.mutate({ id: r.id, status: 'resolved' })}>
                        Traité
                      </Button>
                      <Button size="small" onClick={() => decide.mutate({ id: r.id, status: 'dismissed' })}>
                        Classer
                      </Button>
                    </Space>,
                  ]
                : [],
          },
        ]}
      />
    </PageContainer>
  );
}
