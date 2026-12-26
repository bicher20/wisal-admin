'use client';

import type { ActionType } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Descriptions, Drawer, Empty, Input, Segmented, Space, Table, Tabs, Tag, Typography } from 'antd';
import { Select } from '@/components/select';
import { useRef, useState } from 'react';
import { ContentCourses } from '@/components/content/content-courses';
import { QueryState } from '@/components/query-state';
import { ChangedNotice } from '@/components/review-photos';
import { api, ApiError, apiWithNewFields, explain } from '@/lib/api';
import { differences } from '@/lib/changes';
import { env } from '@/lib/env';
import { fmtDateTime, fmtMad } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { allowedTabs } from '@/lib/permissions';
import { useCan } from '@/lib/session';
import { pageQuery, pageResult } from '@/lib/table';
import { ExampleTag } from '@/components/example-tag';
import { AcademyRegistrations } from '@/components/ops/ops-tables';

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
  language: string;
  elearningUrl: string | null;
  updatedAt?: string;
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
type AdminSession = {
  id: string;
  startsAt: string;
  endsAt: string;
  city: string | null;
  venue: string | null;
  online: boolean;
  /** Lien de la classe virtuelle ; absent des API antérieures. */
  onlineUrl?: string | null;
  capacity: number | null;
  seatsTaken: number;
  price: number;
  status: 'scheduled' | 'cancelled';
  cancelReason: string | null;
  course: { id: string; slug: string; title: string; status: string; format: string };
  organizationName: string;
  counts: { confirmed: number; waitlisted: number; pendingPayment: number; cancelled: number; paidOnline: number };
};

const sessionColumns = {
  date: { title: 'Date', dataIndex: 'startsAt', width: 150, render: (_: unknown, s: AdminSession) => fmtDateTime(s.startsAt) },
  place: { title: 'Lieu', dataIndex: 'city', width: 170, render: (_: unknown, s: AdminSession) => (s.online ? (s.onlineUrl ? `En ligne : ${s.onlineUrl}` : 'En ligne') : [s.venue, s.city].filter(Boolean).join(', ') || '—') },
  seats: { title: 'Places', dataIndex: 'seatsTaken', width: 90, render: (_: unknown, s: AdminSession) => (s.capacity ? `${s.seatsTaken} / ${s.capacity}` : s.seatsTaken) },
  regs: {
    title: 'Inscriptions',
    dataIndex: 'counts',
    width: 230,
    render: (_: unknown, s: AdminSession) => (
      <Space size={4} wrap>
        <Tag color="success">{s.counts.confirmed} confirmée(s)</Tag>
        {s.counts.pendingPayment > 0 && <Tag color="gold">{s.counts.pendingPayment} à payer</Tag>}
        {s.counts.waitlisted > 0 && <Tag>{s.counts.waitlisted} en attente</Tag>}
        {s.counts.paidOnline > 0 && <Tag color="blue">{s.counts.paidOnline} payée(s) en ligne</Tag>}
      </Space>
    ),
  },
  price: { title: 'Prix', dataIndex: 'price', width: 110, render: (_: unknown, s: AdminSession) => (s.price ? fmtMad(s.price) : 'Gratuit') },
  status: { title: 'Statut', dataIndex: 'status', width: 120, render: (_: unknown, s: AdminSession) => (s.status === 'scheduled' ? <Tag color="success">Programmée</Tag> : <Tag>Annulée</Tag>) },
};

const readSessions = (courseId: string) => api<{ items: AdminSession[] }>('/api/admin/academy/sessions', { query: { courseId, when: 'all', limit: 100 } });
const useSessions = (courseId: string) => useQuery({ queryKey: ['academy-admin-sessions', courseId], queryFn: () => readSessions(courseId) });

/** Sessions d'une formation (liste admin de l'API : aussi pour une formation non publiée). */
function Sessions({ c }: { c: Course }) {
  const q = useSessions(c.id);
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {(q.data?.items ?? []).length === 0 ? (
        <Empty description="Aucune session programmée" />
      ) : (
        <Table<AdminSession> rowKey="id" size="small" pagination={false} dataSource={q.data?.items ?? []} columns={[sessionColumns.date, sessionColumns.place, sessionColumns.seats, sessionColumns.regs, sessionColumns.price, sessionColumns.status]} />
      )}
    </QueryState>
  );
}

/** Tout ce que le site publie d'une formation (API : `getCourse`), montré ici : si l'un change, il est à relire. */
const COURSE_LABELS = { title: 'Titre', organizationName: 'Organisme', organizationVerified: 'Vérification', theme: 'Thème', audiences: 'Public', level: 'Niveau', language: 'Langue', format: 'Format', durationHours: 'Durée', trainers: 'Formateurs', accreditation: 'Accréditation', elearningPrice: 'Prix e-learning', elearningUrl: 'Lien e-learning', summary: 'Résumé', description: 'Programme', objectives: 'Objectifs', sessions: 'Sessions' };
type Seen = Course & { sessions: unknown };
const withSessions = (c: Course, sessions: AdminSession[]): Seen => ({ ...c, sessions: sessions.map((s) => [s.id, s.startsAt, s.endsAt, s.city, s.venue, s.online, s.onlineUrl, s.capacity, s.price, s.status]) });
/** Champs changés entre deux versions. Seule la date a bougé : ce que l'écran ne montre pas a changé, à signaler aussi. */
function courseChanges(shown: Seen, now: Seen): string[] {
  const names = differences(shown, now, COURSE_LABELS);
  return names.length || shown.updatedAt === now.updatedAt ? names : ['une information non affichée ici'];
}
/** Formation relue dans sa file, ou null si elle n'y est plus. */
async function readCourse(c: Course): Promise<Course | null> {
  for (let offset = 0; ; offset += 100) {
    const { items } = await api<{ items: Course[] }>('/api/admin/academy/courses', { query: { status: c.status, limit: 100, offset } });
    const found = items.find((x) => x.id === c.id);
    if (found || items.length < 100) return found ?? null;
  }
}

const WHEN: Record<string, string> = { upcoming: 'À venir', past: 'Passées', all: 'Toutes' };

/** Toutes les sessions, toutes formations : remplissage, liste d'attente, paiements en ligne. */
function AllSessions() {
  const [when, setWhen] = useState('upcoming');
  const [status, setStatus] = useState<string | undefined>();
  const [q, setQ] = useState('');
  return (
    <ProTable<AdminSession>
      rowKey="id"
      search={false}
      options={{ reload: true, density: false, setting: false }}
      headerTitle="Sessions de toutes les formations"
      params={{ when, status, q }}
      toolBarRender={() => [
        <Input.Search key="q" allowClear placeholder="Formation, ville ou organisme" style={{ width: 240 }} onSearch={(v) => setQ(v.trim().length >= 2 ? v.trim() : '')} />,
        <Select key="st" allowClear aria-label="Statut" placeholder="Tous les statuts" style={{ width: 160 }} value={status} onChange={setStatus} options={[{ value: 'scheduled', label: 'Programmées' }, { value: 'cancelled', label: 'Annulées' }]} />,
        <Segmented key="w" value={when} onChange={(v) => setWhen(String(v))} options={Object.entries(WHEN).map(([value, label]) => ({ value, label }))} />,
      ]}
      request={async (params) => {
        const p = pageQuery(params);
        const r = await api<{ items: AdminSession[]; total: number }>('/api/admin/academy/sessions', { query: { when, status, q: q || undefined, limit: p.limit, offset: p.offset } });
        return { data: r.items, success: true, total: r.total };
      }}
      pagination={{ defaultPageSize: 20, showSizeChanger: true, pageSizeOptions: [20, 50, 100], showTotal: (t) => `${t} session${t > 1 ? 's' : ''}` }}
      columns={[
        sessionColumns.date,
        {
          title: 'Formation',
          dataIndex: ['course', 'title'],
          ellipsis: true,
          render: (_, s) => (
            <Space orientation="vertical" size={0}>
              {s.course.status === 'published' ? (
                <a href={`${env.NEXT_PUBLIC_SITE_URL}/academy/${s.course.slug}`} target="_blank" rel="noreferrer">
                  {s.course.title}
                </a>
              ) : (
                <span>{s.course.title}</span>
              )}
              <Typography.Text type="secondary">
                {s.organizationName} · <Tag color={STATUS[s.course.status]?.color}>{STATUS[s.course.status]?.label ?? s.course.status}</Tag>
              </Typography.Text>
            </Space>
          ),
        },
        sessionColumns.place,
        sessionColumns.seats,
        sessionColumns.regs,
        sessionColumns.price,
        sessionColumns.status,
      ]}
    />
  );
}

type AcademyMeta = Record<'themes' | 'audiences' | 'levels' | 'languages', Record<string, string>>;

function Detail({ c: opened, onDone }: { c: Course; onDone: () => void }) {
  const { modal, message } = App.useApp();
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [c, setShown] = useState(opened);
  const [changed, setChanged] = useState<string[]>([]);
  const sessions = useSessions(c.id);
  const meta = useQuery({ queryKey: ['academy-meta'], staleTime: 3600_000, queryFn: () => api<AcademyMeta>('/api/academy/meta') }).data;
  const label = (list: keyof AcademyMeta, k: string) => meta?.[list]?.[k] ?? k;
  /** Relit la formation et ses sessions ; `names` : ce qui a changé, null si elle n'est plus dans la file. */
  const reread = async () => {
    const [now, s] = await Promise.all([readCourse(c), readSessions(c.id)]);
    return { now, s, names: now && courseChanges(withSessions(c, sessions.data?.items ?? []), withSessions(now, s.items)) };
  };
  const show = ({ now, s, names }: Awaited<ReturnType<typeof reread>>) => {
    if (!now || !names) {
      void message.warning('Rien n’a été publié : cette formation n’est plus dans cette file, elle a été modifiée ou traitée entre-temps.', 6);
      return onDone();
    }
    setChanged(names.length ? names : ['une information non affichée ici']);
    setShown(now);
    qc.setQueryData(['academy-admin-sessions', c.id], s);
  };
  const decide = useAction(
    async (v: { decision: 'approve' | 'reject'; reason?: string }) => {
      if (v.decision === 'approve') {
        const fresh = await reread();
        if (!fresh.names || fresh.names.length) throw new ApiError(409, 'COURSE_CHANGED', 'Formation modifiée depuis son affichage.', fresh);
      }
      // Version affichée, contrôlée par l'API quand elle connaîtra ce champ ; en attendant, envoi sans lui
      return apiWithNewFields(`/api/admin/academy/courses/${c.id}/decision`, { body: { ...v, updatedAt: c.updatedAt } }, ['updatedAt']);
    },
    {
      success: (r) => ((r as { status?: string }).status === 'published' ? 'Formation publiée' : 'Formation refusée'),
      onSuccess: onDone,
      onError: (e) => {
        if (!(e instanceof ApiError) || e.code !== 'COURSE_CHANGED') return false;
        const fresh = e.details as Awaited<ReturnType<typeof reread>> | undefined;
        if (fresh && 'now' in fresh) show(fresh);
        else void reread().then(show, (err: unknown) => void message.error(explain(err)));
        return true;
      },
    },
  );
  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      <ChangedNotice labels={changed} />
      <Descriptions
        column={1}
        size="small"
        bordered
        items={[
          { key: 's', label: 'Statut', children: <Tag color={STATUS[c.status]?.color}>{STATUS[c.status]?.label ?? c.status}</Tag> },
          { key: 'o', label: 'Organisme', children: <Space>{c.organizationName}{c.organizationVerified ? <Tag color="success">Vérifié</Tag> : <Tag color="warning">Non vérifié</Tag>}</Space> },
          { key: 'a', label: 'Auteur', children: c.authorEmail },
          { key: 'ti', label: 'Titre', children: c.title },
          { key: 'th', label: 'Thème', children: label('themes', c.theme) },
          { key: 'pu', label: 'Public', children: c.audiences.map((x) => label('audiences', x)).join(', ') || '—' },
          { key: 'ni', label: 'Niveau', children: label('levels', c.level) },
          { key: 'la', label: 'Langue', children: label('languages', c.language) },
          { key: 'f', label: 'Format', children: FORMATS[c.format] ?? c.format },
          { key: 'd', label: 'Durée', children: c.durationHours ? `${c.durationHours} h` : '—' },
          { key: 'ac', label: 'Accréditation', children: c.accreditation ?? '—' },
          { key: 't', label: 'Formateurs', children: c.trainers || '—' },
          ...(c.elearningPrice !== null ? [{ key: 'p', label: 'Prix e-learning', children: fmtMad(c.elearningPrice) }] : []),
          ...(c.elearningUrl ? [{ key: 'u', label: 'Lien e-learning (envoyé aux inscrits)', children: <Typography.Text copyable>{c.elearningUrl}</Typography.Text> }] : []),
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
          <Button type="primary" block disabled={!sessions.data} title={sessions.data ? undefined : 'Les sessions doivent être affichées avant d’approuver'} loading={decide.isPending} onClick={() => decide.mutate({ decision: 'approve' })}>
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
  const can = useCan();
  // File de modération d'abord quand des formations attendent (benchmark : files de modération Airbnb, Udemy),
  // sinon le catalogue complet. Le choix de l'utilisateur l'emporte ensuite.
  const pending = useQuery({ queryKey: ['academy-pending-count'], enabled: can('can_moderate'), retry: false, staleTime: 30_000, queryFn: () => api<{ total?: number; items?: unknown[] }>('/api/admin/academy/courses', { query: { status: 'pending_review' } }) });
  const pendingCount = pending.data ? (pending.data.total ?? pending.data.items?.length ?? 0) : 0;
  const [tab, setTab] = useState<string | null>(null);
  const active = tab ?? (pendingCount > 0 ? 'formations' : 'toutes'); // « Toutes » : ouvert à tous ceux qui entrent ici
  return (
    <PageContainer title="Formation">
      <Tabs
        destroyOnHidden
        activeKey={active}
        onChange={setTab}
        items={allowedTabs([
          { key: 'toutes', label: 'Toutes les formations', children: <ContentCourses /> },
          { key: 'formations', droits: ['can_moderate'], label: pendingCount > 0 ? `À modérer (${pendingCount >= 50 ? "50+" : pendingCount})` : 'À modérer', children: <Courses /> },
          { key: 'sessions', droits: ['can_moderate'], label: 'Sessions', children: <AllSessions /> },
          { key: 'inscriptions', droits: ['can_moderate'], label: 'Inscriptions', children: <AcademyRegistrations /> },
        ], can)}
      />
    </PageContainer>
  );
}

function Courses() {
  const ref = useRef<ActionType>(null);
  const [status, setStatus] = useState('pending_review');
  const [open, setOpen] = useState<Course | null>(null);
  return (
    <>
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
          { title: 'Formation', dataIndex: 'title', ellipsis: true, render: (_, c) => <><a>{c.title}</a><ExampleTag row={c} /></> },
          { title: 'Organisme', dataIndex: 'organizationName', width: 220, render: (_, c) => <Space>{c.organizationName}{c.organizationVerified && <Tag color="success">Vérifié</Tag>}</Space> },
          { title: 'Format', dataIndex: 'format', width: 150, render: (_, c) => FORMATS[c.format] ?? c.format },
          { title: 'Soumise le', dataIndex: 'submittedAt', width: 150, render: (_, c) => fmtDateTime(c.submittedAt) },
        ]}
      />
      <Drawer open={!!open} onClose={() => setOpen(null)} size={640} title={open?.title}>
        {open && (
          <Detail
            key={open.id}
            c={open}
            onDone={() => {
              setOpen(null);
              ref.current?.reload();
            }}
          />
        )}
      </Drawer>
    </>
  );
}
