'use client';

import { PageContainer, ProTable } from '@ant-design/pro-components';
import { Typography } from 'antd';
import { api } from '@/lib/api';
import { dayjs, fmtDateTime, fullName } from '@/lib/format';
import { pageQuery, pageResult } from '@/lib/table';

type Entry = { id: string; action: string; targetType: string | null; targetId: string | null; meta: Record<string, unknown> | null; ip: string | null; createdAt: string; actor: { id: string | null; firstName: string | null; lastName: string | null; email: string | null } | null };

/** Journal d'audit : qui a fait quoi, quand (actions sensibles de l'équipe et des utilisateurs). */
export default function Audit() {
  return (
    <PageContainer title="Journal d’audit">
      <ProTable<Entry>
        rowKey="id"
        options={{ reload: true, density: false, setting: false }}
        search={{ labelWidth: 'auto', searchText: 'Filtrer', resetText: 'Réinitialiser' }}
        request={async (params) => {
          const p = pageQuery(params);
          const range = params.createdAt as [string, string] | undefined;
          const items = (
            await api<{ items: Entry[] }>('/api/admin/audit', {
              query: { action: params.action, targetType: params.targetType, targetId: params.targetId, from: range ? dayjs(range[0]).startOf('day').toISOString() : undefined, to: range ? dayjs(range[1]).endOf('day').toISOString() : undefined, limit: p.limit, offset: p.offset },
            })
          ).items;
          return pageResult(items, p.current, p.pageSize);
        }}
        pagination={{ pageSize: 50, showSizeChanger: false }}
        expandable={{ expandedRowRender: (e) => <pre style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap' }}>{JSON.stringify(e.meta ?? {}, null, 2)}</pre>, rowExpandable: (e) => !!e.meta && Object.keys(e.meta).length > 0 }}
        columns={[
          { title: 'Date', dataIndex: 'createdAt', valueType: 'dateRange', render: (_, e) => fmtDateTime(e.createdAt), width: 160 },
          { title: 'Action', dataIndex: 'action', fieldProps: { placeholder: 'ex. listing., auth.login' }, render: (_, e) => <Typography.Text code>{e.action}</Typography.Text> },
          { title: 'Auteur', dataIndex: 'actor', search: false, render: (_, e) => (e.actor?.id ? `${fullName(e.actor)} (${e.actor.email})` : 'Système') },
          { title: 'Type de cible', dataIndex: 'targetType' },
          { title: 'Cible', dataIndex: 'targetId', ellipsis: true, copyable: true },
          { title: 'IP', dataIndex: 'ip', search: false, width: 140 },
        ]}
      />
    </PageContainer>
  );
}
