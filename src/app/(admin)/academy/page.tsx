'use client';

import { PageContainer, ProTable, type ActionType } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { App, Button, Descriptions, Drawer, Empty, Input, Segmented, Space, Table, Tag, Typography } from 'antd';
import { useRef, useState } from 'react';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { env } from '@/lib/env';
import { fmtDateTime, fmtMad } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { pageQuery, pageResult } from '@/lib/table';

const STATUS: Record<string, { label: string; color: string }> = {
  pending_review: { label: 'À modérer', color: 'gold' },
  published: { label: 'Publiée', color: 'success' },
  rejected: { label: 'Refusée', color: 'error' },
  draft: { label: 'Brouillon', color: 'default' },
  archived: { label: 'Archivée', color: 'default' },
};
const FORMATS: Record<string, string> = { in_person: 'Présentiel', live_online: 'En ligne (direct)', elearning: 'E-learning' };

type Course = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  description: string;
  objectives: string[];
  theme: string;
  audiences: string[];
  level: string;
  format: string;
  durationHours: number | null;
  trainers: string | null;
  accreditation: string | null;
  elearningPrice: number | null;
  status: string;
  rejectionReason: string | null;
  submittedAt: string | null;
  organizationName: string;
  organizationVerified: boolean;
  authorEmail: string;
};
type Session = { id: string; startsAt: string; endsAt: string | null; city: string | null; venue: string | null; onlineUrl: string | null; capacity: number | null; seatsTaken: number; price: number; status: string; waitlisted?: number };

/** Sessions d'une formation publiée (lecture via la fiche publique : l'API n'expose pas encore de liste admin des sessions). */
function Sessions({ c }: { c: Course }) {
  const q = useQuery({ queryKey: ['academy-course', c.slug], enabled: c.status === 'published', queryFn: () => api<{ sessions?: Session[] }>(`/api/academy/courses/${c.slug}`) });
  if (c.status !== 'published') return <Typography.Text type="secondary">Les sessions sont visibles une fois la formation publiée.</Typography.Text>;
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {(q.data?.sessions ?? []).length === 0 ? (
        <Empty description="Aucune session programmée" />
      ) : (
        <Table<Session>
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={q.data?.sessions ?? []}
          columns={[
            { title: 'Date', render: (_, s) => fmtDateTime(s.startsAt) },
            { title: 'Lieu', render: (_, s) => (s.onlineUrl ? 'En ligne' : [s.venue, s.city].filter(Boolean).join(', ') || '—') },
            { title: 'Places', render: (_, s) => (s.capacity ? `${s.seatsTaken} / ${s.capacity}` : s.seatsTaken) },
            { title: 'Attente', render: (_, s) => s.waitlisted ?? 0 },
            { title: 'Prix', render: (_, s) => (s.price ? fmtMad(s.price) : 'Gratuit') },
            { title: 'Statut', render: (_, s) => (s.status === 'scheduled' ? <Tag color="success">Programmée</Tag> : <Tag>{s.status === 'cancelled' ? 'Annulée' : s.status}</Tag>) },
          ]}
        />
      )}
    </QueryState>
  );
}

function Detail({ c, onDone }: { c: Course; onDone: () => void }) {
  const { modal } = App.useApp();
  const [reason, setReason] = useState('');
  const decide = useAction((v: { decision: 'approve' | 'reject'; reason?: string }) => api(`/api/admin/academy/courses/${c.id}/decision`, { body: v }), {
    success: (r) => ((r as { status?: string }).status === 'published' ? 'Formation publiée' : 'Formation refusée'),
    onSuccess: onDone,
  });
  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      <Descriptions
        column={1}
        size="small"
        bordered
        items={[
          { key: 's', label: 'Statut', children: <Tag color={STATUS[c.status]?.color}>{STATUS[c.status]?.label ?? c.status}</Tag> },
          { key: 'o', label: 'Organisme', children: <Space>{c.organizationName}{c.organizationVerified ? <Tag color="success">Vérifié</Tag> : <Tag color="warning">Non vérifié</Tag>}</Space> },
          { key: 'a', label: 'Auteur', children: c.authorEmail },
          { key: 'f', label: 'Format', children: FORMATS[c.format] ?? c.format },
          { key: 'd', label: 'Durée', children: c.durationHours ? `${c.durationHours} h` : '—' },
          { key: 'ac', label: 'Accréditation', children: c.accreditation ?? '—' },
          { key: 't', label: 'Formateurs', children: c.trainers || '—' },
          ...(c.elearningPrice !== null ? [{ key: 'p', label: 'Prix e-learning', children: fmtMad(c.elearningPrice) }] : []),
          { key: 'sub', label: 'Soumise le', children: fmtDateTime(c.submittedAt) },
          ...(c.rejectionReason ? [{ key: 'r', label: 'Motif de refus', children: c.rejectionReason }] : []),
        ]}
      />
      <div>
        <Typography.Title level={5}>Résumé</Typography.Title>
        <Typography.Paragraph>{c.summary}</Typography.Paragraph>
        <Typography.Title level={5}>Programme</Typography.Title>
        <Typography.Paragraph style={{ whiteSpace: 'pre-line' }}>{c.description}</Typography.Paragraph>
        {c.objectives.length > 0 && (
          <>
            <Typography.Title level={5}>Objectifs</Typography.Title>
            <ul>{c.objectives.map((o) => <li key={o}>{o}</li>)}</ul>
          </>
        )}
      </div>
      <div>
        <Typography.Title level={5}>Sessions</Typography.Title>
        <Sessions c={c} />
      </div>
      {c.status === 'published' && (
        <a href={`${env.NEXT_PUBLIC_SITE_URL}/academy/${c.slug}`} target="_blank" rel="noreferrer">
          Voir sur le site
        </a>
      )}
      {c.status === 'pending_review' && (
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Button type="primary" block loading={decide.isPending} onClick={() => decide.mutate({ decision: 'approve' })}>
            Approuver et publier
          </Button>
          <Input.TextArea rows={3} placeholder="Motif du refus (envoyé à l’organisme)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} showCount />
          <Button
            danger
            block
            disabled={reason.trim().length < 3}
            loading={decide.isPending}
            onClick={() => modal.confirm({ title: 'Refuser cette formation ?', content: 'L’organisme reçoit le motif et peut corriger sa fiche.', okText: 'Refuser', cancelText: 'Annuler', okButtonProps: { danger: true }, onOk: () => decide.mutateAsync({ decision: 'reject', reason: reason.trim() }) })}
          >
            Refuser
          </Button>
        </Space>
      )}
    </Space>
  );
}

/** Academy : modération des formations soumises par les organismes, vue des sessions. */
export default function AcademyAdmin() {
  const ref = useRef<ActionType>(null);
  const [status, setStatus] = useState('pending_review');
  const [open, setOpen] = useState<Course | null>(null);
  return (
    <PageContainer title="Academy — formations">
      <ProTable<Course>
        actionRef={ref}
        rowKey="id"
        search={false}
        options={{ reload: true, density: false, setting: false }}
        params={{ status }}
        toolBarRender={() => [<Segmented key="s" value={status} onChange={(v) => setStatus(String(v))} options={Object.entries(STATUS).map(([value, s]) => ({ value, label: s.label }))} />]}
        request={async (params) => {
          const p = pageQuery(params);
          const items = (await api<{ items: Course[] }>('/api/admin/academy/courses', { query: { status, limit: p.limit, offset: p.offset } })).items;
          return pageResult(items, p.current, p.pageSize);
        }}
        pagination={{ pageSize: 20, showSizeChanger: false }}
        onRow={(c) => ({ onClick: () => setOpen(c), style: { cursor: 'pointer' } })}
        columns={[
          { title: 'Formation', dataIndex: 'title', ellipsis: true, render: (_, c) => <a>{c.title}</a> },
          { title: 'Organisme', dataIndex: 'organizationName', width: 220, render: (_, c) => <Space>{c.organizationName}{c.organizationVerified && <Tag color="success">Vérifié</Tag>}</Space> },
          { title: 'Format', dataIndex: 'format', width: 150, render: (_, c) => FORMATS[c.format] ?? c.format },
          { title: 'Soumise le', dataIndex: 'submittedAt', width: 150, render: (_, c) => fmtDateTime(c.submittedAt) },
        ]}
      />
      <Drawer open={!!open} onClose={() => setOpen(null)} size={640} title={open?.title}>
        {open && (
          <Detail
            c={open}
            onDone={() => {
              setOpen(null);
              ref.current?.reload();
            }}
          />
        )}
      </Drawer>
    </PageContainer>
  );
}
