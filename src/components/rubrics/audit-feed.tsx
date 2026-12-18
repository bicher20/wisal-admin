'use client';

import { ProTable } from '@ant-design/pro-components';
import { Alert, Typography } from 'antd';
import { useState } from 'react';
import { ApiError, api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useStaff } from '@/lib/staff';
import { pageQuery, pageResult } from '@/lib/table';

export type AuditRow = { id: string; actorId: string | null; action: string; targetType: string | null; targetId: string | null; meta: Record<string, unknown> | null; ip: string | null; createdAt: string };

/**
 * Journal filtré sur une action (ex. déblocages de CV) : lecture du journal d'audit, réservé aux super administrateurs par l'API.
 * Les colonnes métier sont fournies par l'écran appelant.
 */
export function AuditFeed({ action, title, columns }: { action: string | string[]; title: string; columns: { title: string; render: (r: AuditRow) => React.ReactNode }[] }) {
  const [denied, setDenied] = useState(false);
  const staff = useStaff();
  const actions = Array.isArray(action) ? action : [action];
  if (denied) return <Alert type="info" showIcon title="Réservé aux super administrateurs" description="Ce journal s’appuie sur le journal d’audit, accessible aux super administrateurs." />;
  return (
    <ProTable<AuditRow>
      rowKey="id"
      headerTitle={title}
      search={false}
      options={{ reload: true, density: false, setting: false }}
      request={async (params) => {
        const p = pageQuery(params);
        try {
          const lists = await Promise.all(actions.map((a) => api<{ items: AuditRow[] }>('/api/admin/audit', { query: { action: a, limit: p.limit, offset: p.offset } })));
          const items = lists.flatMap((l) => l.items).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, p.limit);
          return pageResult(items, p.current, p.pageSize);
        } catch (e) {
          if (e instanceof ApiError && e.status === 403) setDenied(true);
          throw e;
        }
      }}
      pagination={{ pageSize: 50, showSizeChanger: false }}
      columns={[
        { title: 'Date', dataIndex: 'createdAt', width: 150, render: (_, r) => fmtDateTime(r.createdAt) },
        { title: 'Auteur', dataIndex: 'actorId', width: 220, render: (_, r) => (staff.items.some((s) => s.id === r.actorId) ? staff.name(r.actorId) : <Typography.Text code copyable>{r.actorId ?? '—'}</Typography.Text>) },
        ...columns.map((c, i) => ({ title: c.title, key: `c${i}`, render: (_: unknown, r: AuditRow) => c.render(r) })),
      ]}
    />
  );
}
