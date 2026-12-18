'use client';

import { ModalForm, PageContainer, ProFormDateTimePicker, ProFormSelect, ProFormText, ProFormTextArea, ProTable, type ActionType } from '@ant-design/pro-components';
import { App, Button, Tabs, Tag, Typography } from 'antd';
import { useRef } from 'react';
import { AuditFeed } from '@/components/rubrics/audit-feed';
import { ListingsModeration } from '@/components/rubrics/listings-moderation';
import { api } from '@/lib/api';
import { dayjs, fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';

const KINDS: Record<string, string> = { fair: 'Salon / forum', open_day: 'Journée portes ouvertes', congress: 'Congrès / journée scientifique', workshop: 'Atelier', other: 'Autre' };
const EVENT_STATUS: Record<string, { label: string; color: string }> = { draft: { label: 'Brouillon', color: 'default' }, published: { label: 'Publié', color: 'success' }, archived: { label: 'Archivé', color: 'default' } };

type CampusEvent = { id: string; title: string; kind: string; description: string; city: string; venue: string | null; startsAt: string; endsAt: string | null; organizer: string | null; externalUrl: string | null; status: string };
type EventForm = Omit<CampusEvent, 'id' | 'venue' | 'endsAt' | 'organizer' | 'externalUrl'> & { venue?: string; endsAt?: string; organizer?: string; externalUrl?: string };

const clean = (v: EventForm) => {
  const out: Record<string, unknown> = { ...v, startsAt: dayjs(v.startsAt).toISOString() };
  for (const k of ['venue', 'organizer', 'externalUrl'] as const) if (!v[k]) delete out[k];
  if (v.endsAt) out.endsAt = dayjs(v.endsAt).toISOString();
  else delete out.endsAt;
  return out;
};

function EventFormModal({ initial, trigger, onDone }: { initial?: CampusEvent; trigger: React.ReactElement; onDone: () => void }) {
  const save = useAction((v: EventForm) => (initial ? api(`/api/admin/campus/events/${initial.id}`, { method: 'PATCH', body: clean(v) }) : api('/api/admin/campus/events', { body: clean(v) })), { success: 'Événement enregistré', onSuccess: onDone });
  return (
    <ModalForm<EventForm>
      title={initial ? `Modifier « ${initial.title} »` : 'Nouvel événement Campus'}
      trigger={trigger}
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
      <ProFormDateTimePicker name="endsAt" label="Fin" fieldProps={{ format: 'DD/MM/YYYY HH:mm' }} />
      <ProFormText name="organizer" label="Organisateur" rules={[{ max: 160 }]} />
      <ProFormText name="externalUrl" label="Lien d’inscription ou d’information" rules={[{ type: 'url', message: 'Adresse http(s) attendue.' }]} />
      <ProFormSelect name="status" label="Statut" options={Object.entries(EVENT_STATUS).map(([value, s]) => ({ value, label: s.label }))} tooltip="Seuls les événements publiés et à venir sont visibles sur le site." />
    </ModalForm>
  );
}

function CampusEvents() {
  const { modal } = App.useApp();
  const ref = useRef<ActionType>(null);
  const reload = () => ref.current?.reload();
  const del = useAction((id: string) => api(`/api/admin/campus/events/${id}`, { method: 'DELETE' }), { success: 'Événement supprimé', onSuccess: reload });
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
        { title: 'Titre', dataIndex: 'title', ellipsis: true },
        { title: 'Type', dataIndex: 'kind', width: 190, render: (_, e) => KINDS[e.kind] ?? e.kind },
        { title: 'Ville', dataIndex: 'city', width: 130 },
        { title: 'Début', dataIndex: 'startsAt', width: 150, render: (_, e) => fmtDateTime(e.startsAt) },
        { title: 'Statut', dataIndex: 'status', width: 110, render: (_, e) => <Tag color={EVENT_STATUS[e.status]?.color}>{EVENT_STATUS[e.status]?.label ?? e.status}</Tag> },
        {
          title: '',
          valueType: 'option',
          width: 160,
          render: (_, e) => [
            <EventFormModal key="e" initial={e} trigger={<a>Modifier</a>} onDone={reload} />,
            <a key="d" onClick={() => modal.confirm({ title: `Supprimer « ${e.title} » ?`, okText: 'Supprimer', cancelText: 'Annuler', okButtonProps: { danger: true }, onOk: () => del.mutateAsync(e.id) })}>
              Supprimer
            </a>,
          ],
        },
      ]}
    />
  );
}

const meta = (k: string) => (r: { meta: Record<string, unknown> | null }) => (r.meta?.[k] === undefined ? '—' : String(r.meta[k]));

/** Career + Campus : offres d'emploi à modérer, événements Campus, déblocages de CV et équipes de recrutement. */
export default function CareerAdmin() {
  return (
    <PageContainer title="Career + Campus">
      <Tabs
        destroyOnHidden
        items={[
          { key: 'offres', label: 'Offres d’emploi', children: <ListingsModeration embedded fixedRubric="career" /> },
          { key: 'campus', label: 'Événements Campus', children: <CampusEvents /> },
          {
            key: 'cv',
            label: 'Déblocages de CV',
            children: (
              <AuditFeed
                action="career.cv_unlocked"
                title="CVthèque : profils débloqués par les recruteurs"
                columns={[
                  { title: 'Candidat', render: (r) => <Typography.Text code copyable>{r.targetId}</Typography.Text> },
                  { title: 'Crédits débités', render: meta('charged') },
                  { title: 'Type de recruteur', render: meta('recruiterType') },
                ]}
              />
            ),
          },
          {
            key: 'recruteurs',
            label: 'Recruteurs',
            children: (
              <AuditFeed
                action={['career.recruiter_granted', 'career.recruiter_revoked']}
                title="Membres nommés ou retirés « recruteur » par les structures"
                columns={[
                  { title: 'Action', render: (r) => (r.action.endsWith('granted') ? <Tag color="success">Nommé</Tag> : <Tag>Retiré</Tag>) },
                  { title: 'Structure', render: (r) => <Typography.Text code copyable>{r.targetId}</Typography.Text> },
                  { title: 'Membre', render: (r) => <Typography.Text code copyable>{String(r.meta?.userId ?? '—')}</Typography.Text> },
                ]}
              />
            ),
          },
        ]}
      />
    </PageContainer>
  );
}
