'use client';

import { PageContainer, ProFormDateTimePicker, ProFormSelect, ProFormText, ProFormTextArea, type ActionType } from '@ant-design/pro-components';
import { ProTable } from '@/components/pro-table';
import { useQuery } from '@tanstack/react-query';
import { App, Button, Input, Tabs, Tag } from 'antd';
import { useRef, useState } from 'react';
import { ContentListings } from '@/components/content/content-listings';
import { trashDuration, useTrashConfirm, useTrashDays } from '@/components/content/shared';
import { JobApplications } from '@/components/ops/ops-tables';
import { ListingsModeration } from '@/components/rubrics/listings-moderation';
import { api, ApiError } from '@/lib/api';
import { ChangedElsewhere, mergeChanges, refuseUnseen, stillThere, useOutdatedList } from '@/lib/changes';
import { dayjs, fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { allowedTabs } from '@/lib/permissions';
import { useCan } from '@/lib/session';
import { ExampleTag } from '@/components/example-tag';
import { ModalForm } from '@/components/keep-draft';

const KINDS: Record<string, string> = { fair: 'Salon / forum', open_day: 'Journée portes ouvertes', congress: 'Congrès / journée scientifique', workshop: 'Atelier', other: 'Autre' };
const EVENT_STATUS: Record<string, { label: string; color: string }> = { draft: { label: 'Brouillon', color: 'default' }, published: { label: 'Publié', color: 'success' }, archived: { label: 'Archivé', color: 'default' } };

type CampusEvent = { id: string; title: string; kind: string; description: string; city: string; venue: string | null; startsAt: string; endsAt: string | null; organizer: string | null; externalUrl: string | null; status: string; trashId?: string | null };
type EventForm = Omit<CampusEvent, 'id' | 'venue' | 'endsAt' | 'organizer' | 'externalUrl'> & { venue?: string; endsAt?: string; organizer?: string; externalUrl?: string };

const LABELS = { title: 'Titre', kind: 'Type', description: 'Description', city: 'Ville', venue: 'Lieu', startsAt: 'Début', endsAt: 'Fin', organizer: 'Organisateur', externalUrl: 'Lien d’inscription ou d’information', status: 'Statut' };
/** Champs modifiables d'un événement, dates au même format des deux côtés pour les comparer. */
const fields = (e: CampusEvent) => Object.fromEntries(Object.keys(LABELS).map((k) => [k, k.endsWith('sAt') && e[k as 'startsAt'] ? dayjs(e[k as 'startsAt']).toISOString() : (e[k as keyof CampusEvent] ?? null)]));

const OPTIONAL = ['venue', 'organizer', 'externalUrl', 'endsAt'] as const;
/** Corps de l'API : un champ facultatif vide est omis à la création, et vaut null à la modification (A03-17). */
const clean = (v: EventForm, editing: boolean) => {
  const out: Record<string, unknown> = { ...v, startsAt: dayjs(v.startsAt).toISOString(), ...(v.endsAt ? { endsAt: dayjs(v.endsAt).toISOString() } : {}) };
  for (const k of OPTIONAL)
    if (!v[k]) {
      if (editing) out[k] = null;
      else delete out[k];
    }
  return out;
};
/** L'API en place refuse encore d'effacer un champ : à dire clairement, au lieu d'annoncer « Événement enregistré ». */
const cannotClear = (e: unknown) => e instanceof ApiError && e.code === 'VALIDATION_ERROR' && Array.isArray(e.details) && (e.details as { code?: string; path?: unknown[] }[]).some((i) => i.code === 'invalid_type' && OPTIONAL.includes(String(i.path?.[0]) as (typeof OPTIONAL)[number]));

function EventFormModal({ initial, trigger, onDone }: { initial?: CampusEvent; trigger: React.ReactElement; onDone: () => void }) {
  const { message } = App.useApp();
  const [opened, setOpened] = useState(initial && fields(initial));
  const outdated = useOutdatedList(onDone);
  /** Modification : seuls les champs changés partent, pour ne pas effacer ceux qu'un collègue a changés depuis l'ouverture. */
  const update = async (id: string, seen: object, v: EventForm) => {
    const now = stillThere((await api<{ items: CampusEvent[] }>('/api/admin/campus/events')).items, id);
    const diff = mergeChanges<Record<string, unknown>>(seen as Record<string, unknown>, fields(now), clean(v, true), LABELS);
    if (diff?.changes.status === 'published') refuseUnseen(seen, fields(now), LABELS);
    return diff && api(`/api/admin/campus/events/${id}`, { method: 'PATCH', body: diff.changes });
  };
  const save = useAction((v: EventForm) => (initial && opened ? update(initial.id, opened, v) : api('/api/admin/campus/events', { body: clean(v, false) })), {
    success: (r) => (r === null ? 'Aucune modification à enregistrer' : 'Événement enregistré'),
    onSuccess: onDone,
    onError: (e) => {
      outdated.note(e);
      if (e instanceof ChangedElsewhere) setOpened(e.seen as typeof opened);
      if (!initial || !cannotClear(e)) return false;
      void message.error('Rien n’a été enregistré : ce champ ne peut pas encore être vidé (le serveur doit d’abord être mis à jour).', 6);
      return true;
    },
  });
  return (
    <ModalForm<EventForm>
      title={initial ? `Modifier « ${initial.title} »` : 'Nouvel événement Campus'}
      trigger={trigger}
      onOpenChange={(open) => {
        if (open) setOpened(initial && fields(initial));
        else outdated.closed();
      }}
      // Sans cela, l'affichage JJ/MM/AAAA devient la valeur : 05/12 serait enregistré le 12 mai
      dateFormatter={(d) => d.toISOString()}
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      modalProps={{ destroyOnHidden: true }}
      initialValues={initial ? { ...initial, venue: initial.venue ?? undefined, endsAt: initial.endsAt ?? undefined, organizer: initial.organizer ?? undefined, externalUrl: initial.externalUrl ?? undefined } : { kind: 'fair', status: 'draft' }}
      onFinish={async (v) => {
        await save.mutateAsync(v);
        return true;
      }}
    >
      <ProFormText name="title" label="Titre" rules={[{ required: true, min: 5, max: 160 }]} />
      <ProFormSelect name="kind" label="Type" options={Object.entries(KINDS).map(([value, label]) => ({ value, label }))} rules={[{ required: true }]} />
      <ProFormTextArea name="description" label="Description" rules={[{ required: true, min: 20, max: 6000 }]} fieldProps={{ rows: 5, showCount: true, maxLength: 6000 }} />
      <ProFormText name="city" label="Ville" rules={[{ required: true, min: 2, max: 80 }]} />
      <ProFormText name="venue" label="Lieu" rules={[{ max: 160 }]} />
      <ProFormDateTimePicker name="startsAt" label="Début" rules={[{ required: true }]} fieldProps={{ format: 'DD/MM/YYYY HH:mm' }} />
      <ProFormDateTimePicker
        name="endsAt"
        label="Fin"
        fieldProps={{ format: 'DD/MM/YYYY HH:mm' }}
        dependencies={['startsAt']}
        rules={[({ getFieldValue }) => ({ validator: async (_, end) => { if (end && getFieldValue('startsAt') && dayjs(end).isBefore(dayjs(getFieldValue('startsAt')))) throw new Error('La fin doit suivre le début.'); } })]}
      />
      <ProFormText name="organizer" label="Organisateur" rules={[{ max: 160 }]} />
      <ProFormText name="externalUrl" label="Lien d’inscription ou d’information" rules={[{ type: 'url', message: 'Adresse http(s) attendue.' }]} />
      <ProFormSelect name="status" allowClear={false} label="Statut" options={Object.entries(EVENT_STATUS).map(([value, s]) => ({ value, label: s.label }))} tooltip="Seuls les événements publiés et à venir sont visibles sur le site." />
    </ModalForm>
  );
}

function CampusEvents() {
  const ref = useRef<ActionType>(null);
  const reload = () => ref.current?.reload();
  const trashConfirm = useTrashConfirm();
  const trashDays = useTrashDays();
  const del = useAction((v: { id: string; reason?: string }) => api(`/api/admin/campus/events/${v.id}`, { method: 'DELETE', body: v.reason ? { reason: v.reason } : {} }), { success: `Événement mis à la corbeille (restaurable pendant ${trashDuration(trashDays)})`, onSuccess: reload });
  const restore = useAction((id: string) => api(`/api/admin/campus/events/${id}/restore`, { body: {} }), { success: 'Événement restauré', onSuccess: reload });
  return (
    <ProTable<CampusEvent>
      actionRef={ref}
      rowKey="id"
      search={false}
      options={{ reload: true, density: false, setting: false }}
      headerTitle="Salons, journées portes ouvertes, congrès étudiants"
      toolBarRender={() => [<EventFormModal key="n" trigger={<Button type="primary">Nouvel événement</Button>} onDone={reload} />]}
      request={async () => ({ data: (await api<{ items: CampusEvent[] }>('/api/admin/campus/events')).items, success: true })}
      pagination={{ pageSize: 20, showSizeChanger: false }}
      columns={[
        { title: 'Titre', dataIndex: 'title', ellipsis: true, render: (_, e) => <>{e.title}<ExampleTag row={e} /></> },
        { title: 'Type', dataIndex: 'kind', width: 190, render: (_, e) => KINDS[e.kind] ?? e.kind },
        { title: 'Ville', dataIndex: 'city', width: 130 },
        { title: 'Début', dataIndex: 'startsAt', width: 150, render: (_, e) => fmtDateTime(e.startsAt) },
        { title: 'Statut', dataIndex: 'status', width: 110, render: (_, e) => (e.trashId ? <Tag color="error">Corbeille</Tag> : <Tag color={EVENT_STATUS[e.status]?.color}>{EVENT_STATUS[e.status]?.label ?? e.status}</Tag>) },
        {
          title: '',
          valueType: 'option',
          width: 200,
          render: (_, e) =>
            e.trashId
              ? [
                  <a key="r" onClick={() => restore.mutate(e.id)} data-testid={`event-restore-${e.id}`}>
                    Restaurer
                  </a>,
                ]
              : [
                  <EventFormModal key="e" initial={e} trigger={<a>Modifier</a>} onDone={reload} />,
                  <a key="d" style={{ color: 'var(--ant-color-error)' }} onClick={() => trashConfirm(e.title, null, (reason) => del.mutateAsync({ id: e.id, reason }))} data-testid={`event-trash-${e.id}`}>
                    Mettre à la corbeille
                  </a>,
                ],
        },
      ]}
    />
  );
}

type Unlock = { id: string; createdAt: string; creditsSpent: number; recruiter: { id: string; name: string; email: string; accountType: string }; organization: { id: string; name: string } | null; candidate: { id: string; name: string; profession: string | null; city: string | null } };
type Recruiter = { organization: { id: string; name: string; type: string }; user: { id: string; name: string; email: string }; grantedBy: string | null; createdAt: string };

/** Liste paginée de l'API Career admin (droit « supervision Career » : commerciaux et modération). */
function CareerTable<T extends object>({ path, title, rowKey, placeholder, columns }: { path: string; title: string; rowKey: (r: T) => string; placeholder: string; columns: NonNullable<Parameters<typeof ProTable<T>>[0]['columns']> }) {
  const [q, setQ] = useState('');
  return (
    <ProTable<T>
      rowKey={rowKey}
      headerTitle={title}
      search={false}
      options={{ reload: true, density: false, setting: false }}
      params={{ q }}
      toolBarRender={() => [<Input.Search key="q" allowClear placeholder={placeholder} style={{ width: 260 }} onSearch={(v) => setQ(v.trim().length >= 2 ? v.trim() : '')} />]}
      request={async (params) => {
        const r = await api<{ items: T[]; total: number }>(path, { query: { q: q || undefined, page: params.current ?? 1, pageSize: params.pageSize ?? 20 } });
        return { data: r.items, success: true, total: r.total };
      }}
      pagination={{ defaultPageSize: 20, showSizeChanger: true, pageSizeOptions: [20, 50, 100], showTotal: (t) => `${t} au total` }}
      columns={columns}
    />
  );
}

const ACCOUNT: Record<string, string> = { practitioner: 'Praticien', clinic: 'Cabinet', agency: 'Agence', supplier: 'Fournisseur', lab: 'Laboratoire', training_org: 'Organisme de formation' };

/** Career + Campus : offres d'emploi à modérer, événements Campus, déblocages de CV et équipes de recrutement. */
export default function CareerAdmin() {
  const can = useCan();
  // Comme Formation (CORRECTIFS-B) : la file « À modérer (n) » s'ouvre d'abord quand des offres attendent ; sinon toutes les offres.
  const pending = useQuery({ queryKey: ['career-pending-count'], enabled: can('can_moderate'), retry: false, staleTime: 30_000, queryFn: () => api<{ items: unknown[] }>('/api/admin/moderation/listings', { query: { status: 'pending_review', rubric: 'career', limit: 50, offset: 0 } }) });
  const pendingCount = pending.data?.items.length ?? 0;
  const [tab, setTab] = useState<string | null>(null);
  const tabs = allowedTabs([
    { key: 'offres', droits: ['can_manage_content'], label: 'Offres d’emploi', children: <ContentListings rubric="career" title="Toutes les offres (emplois, stages, remplacements)" /> },
    { key: 'campus-offres', droits: ['can_manage_content'], label: 'Stages et premiers emplois (Campus)', children: <ContentListings rubric="career" levels={['student', 'junior']} title="Offres affichées dans Campus" /> },
    { key: 'moderation', droits: ['can_moderate'], label: pendingCount > 0 ? `À modérer (${pendingCount >= 50 ? '50+' : pendingCount})` : 'À modérer', children: <ListingsModeration embedded fixedRubric="career" /> },
    { key: 'campus', droits: ['can_edit_content'], label: 'Événements Campus', children: <CampusEvents /> },
    { key: 'candidatures', droits: ['can_supervise_career'], label: 'Candidatures', children: <JobApplications /> },
    {
      key: 'cv',
      droits: ['can_supervise_career'],
      label: 'Déblocages de CV',
      children: (
        <CareerTable<Unlock>
          path="/api/admin/career/cv-unlocks"
          title="CVthèque : profils débloqués par les recruteurs"
          rowKey={(r) => r.id}
          placeholder="Recruteur, structure ou candidat"
          columns={[
            { title: 'Date', dataIndex: 'createdAt', width: 150, render: (_, r) => fmtDateTime(r.createdAt) },
            { title: 'Recruteur', dataIndex: ['recruiter', 'name'], render: (_, r) => `${r.recruiter.name} · ${r.recruiter.email}` },
            { title: 'Type', dataIndex: ['recruiter', 'accountType'], width: 140, render: (_, r) => ACCOUNT[r.recruiter.accountType] ?? r.recruiter.accountType },
            { title: 'Structure', dataIndex: ['organization', 'name'], render: (_, r) => r.organization?.name ?? '—' },
            { title: 'Candidat', dataIndex: ['candidate', 'name'], render: (_, r) => [r.candidate.name, r.candidate.profession, r.candidate.city].filter(Boolean).join(' · ') },
            { title: 'Crédits', dataIndex: 'creditsSpent', width: 90 },
          ]}
        />
      ),
    },
    {
      key: 'recruteurs',
      droits: ['can_supervise_career'],
      label: 'Recruteurs',
      children: (
        <CareerTable<Recruiter>
          path="/api/admin/career/recruiters"
          title="Membres nommés « recruteur » par les structures"
          rowKey={(r) => `${r.organization.id}:${r.user.id}`}
          placeholder="Membre ou structure"
          columns={[
            { title: 'Structure', dataIndex: ['organization', 'name'] },
            { title: 'Membre', dataIndex: ['user', 'name'], render: (_, r) => `${r.user.name} · ${r.user.email}` },
            { title: 'Nommé par', dataIndex: 'grantedBy', width: 180, render: (_, r) => r.grantedBy ?? '—' },
            { title: 'Depuis le', dataIndex: 'createdAt', width: 150, render: (_, r) => fmtDateTime(r.createdAt) },
          ]}
        />
      ),
    },
  ], can);
  const wanted = tab ?? (pendingCount > 0 ? 'moderation' : 'offres');
  return (
    <PageContainer title="Emploi et Campus">
      <Tabs destroyOnHidden activeKey={tabs.some((t) => t.key === wanted) ? wanted : tabs[0]?.key} onChange={setTab} items={tabs} />
    </PageContainer>
  );
}
