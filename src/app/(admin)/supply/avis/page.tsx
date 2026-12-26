'use client';

import type { ActionType } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { Button, Rate, Tag } from 'antd';
import { useRef } from 'react';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';

type Review = { id: string; rating: number; comment: string | null; hidden: boolean; createdAt: string; product: string };

/** Supply : modération des avis clients (masquer / réafficher). Seuls les acheteurs d'un produit livré peuvent laisser un avis. */
export default function SupplyReviews() {
  const ref = useRef<ActionType>(null);
  const toggle = useAction((v: { id: string; hidden: boolean }) => api(`/api/admin/supply/reviews/${v.id}`, { method: 'PATCH', body: { hidden: v.hidden } }), {
    success: (r) => ((r as { hidden?: boolean }).hidden ? 'Avis masqué' : 'Avis réaffiché'),
    onSuccess: () => ref.current?.reload(),
  });
  return (
    <PageContainer title="Fournitures — avis clients">
      <ProTable<Review>
        actionRef={ref}
        rowKey="id"
        search={false}
        options={{ reload: true, density: false, setting: false }}
        request={async () => ({ data: (await api<{ items: Review[] }>('/api/admin/supply/reviews')).items, success: true })}
        pagination={{ pageSize: 20, showSizeChanger: false }}
        columns={[
          { title: 'Produit', dataIndex: 'product', width: 240, ellipsis: true },
          { title: 'Note', dataIndex: 'rating', width: 150, render: (_, r) => <Rate disabled value={r.rating} style={{ fontSize: 14 }} /> },
          { title: 'Commentaire', dataIndex: 'comment', render: (_, r) => r.comment ?? '—' },
          { title: 'Date', dataIndex: 'createdAt', width: 150, render: (_, r) => fmtDateTime(r.createdAt) },
          { title: 'État', dataIndex: 'hidden', width: 100, render: (_, r) => (r.hidden ? <Tag>Masqué</Tag> : <Tag color="success">Visible</Tag>) },
          {
            title: '',
            valueType: 'option',
            width: 120,
            render: (_, r) => [
              <Button key="t" size="small" danger={!r.hidden} loading={toggle.isPending && toggle.variables?.id === r.id} onClick={() => toggle.mutate({ id: r.id, hidden: !r.hidden })}>
                {r.hidden ? 'Réafficher' : 'Masquer'}
              </Button>,
            ],
          },
        ]}
      />
    </PageContainer>
  );
}
