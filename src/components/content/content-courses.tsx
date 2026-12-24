'use client';

import { ProForm, ProFormDateTimePicker, ProFormDigit, ProFormSelect, ProFormText, ProFormTextArea, type ActionType } from '@ant-design/pro-components';
import { ProTable } from '@/components/pro-table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Col, Descriptions, Drawer, Form, Input, Row, Segmented, Select, Space, Table, Tabs, Tag, Typography } from 'antd';
import { useRef, useState } from 'react';
import { useKeptForm, type OntoFresh } from '@/components/kept-form';
import { changedFields, NOTHING, stillThere, useWholeEdit } from '@/lib/changes';
import { api, explain } from '@/lib/api';
import { publicUrl } from '@/lib/content-fields';
import { fmtDate, fmtDateTime, fmtMad } from '@/lib/format';
import { saved, useAction } from '@/lib/hooks';
import { TagSelect } from '@/components/tags/tag-select';
import { History, SelectedBar, trashDuration, useBulk, useCsvDownload, useTrashConfirm, rowsSeen, useSeenBeforePublish, useTrashDays } from './shared';
import { KeepDraft, ModalForm } from '@/components/keep-draft';
import { removeDraft } from '@/lib/form-drafts';

const STATUS: Record<string, { label: string; color: string }> = {
  draft: { label: 'Brouillon', color: 'default' },
  pending_review: { label: 'À modérer', color: 'gold' },
  published: { label: 'Publiée', color: 'success' },
  rejected: { label: 'À corriger', color: 'error' },
  archived: { label: 'Archivée', color: 'default' },
};
type Meta = { themes: Record<string, string>; formats: Record<string, string>; audiences: Record<string, string>; levels: Record<string, string>; languages: Record<string, string> };
type Session = { id: string; startsAt: string; endsAt: string; city: string | null; venue: string | null; onlineUrl: string | null; capacity: number | null; seatsTaken: number; price: number; registrationDeadline: string | null; status: 'scheduled' | 'cancelled'; cancelReason: string | null };
type CourseRow = {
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
  language: string;
  durationHours: number | null;
  trainers: string | null;
  accreditation: string | null;
  elearningPrice: number | null;
  elearningUrl: string | null;
  status: string;
  rejectionReason: string | null;
  organizationId: string | null;
  organizationName: string;
  authorEmail: string;
  upcomingSessions: number;
  registrations: number;
  updatedAt: string;
  trashId: string | null;
};
type CourseDetail = CourseRow & { tags: { slug: string; label: string; facet: string }[]; sessions: Session[]; trash: { id: string; deletedAt: string; purgeAfter: string; previousStatus: string; reason: string | null } | null; impact: { sessions: number; registrations: number; paidRegistrations: number } };

const opts = (m?: Record<string, string>) => Object.entries(m ?? {}).map(([value, label]) => ({ value, label }));
const useMeta = () => useQuery({ queryKey: ['academy-meta'], staleTime: 3600_000, queryFn: () => api<Meta>('/api/academy/meta') });
const WISAL = '__wisal__';

type TrainingOrg = { id: string; name: string; city: string | null; verificationStatus: string };
const orgLabel = (o: TrainingOrg) => `${o.name}${o.city ? ` · ${o.city}` : ''}${o.verificationStatus === 'approved' ? ' · vérifié' : ''}`;

/** Champs d'une formation (création et modification). */
function CourseFields({ current, knownTags = [] }: { current?: { id: string; name: string } | null; knownTags?: { slug: string; label: string; facet: string }[] }) {
  const meta = useMeta();
  const m = meta.data;
  return (
    <>
      <ProFormSelect
        name="organizationId"
        label="Organisme de formation"
        rules={[{ required: true, message: 'Choisissez l’organisme (ou Wisal).' }]}
        showSearch
        debounceTime={300}
        // Recherche côté API (nom de l'organisme) : la liste n'est pas limitée aux premiers résultats
        request={async ({ keyWords }: { keyWords?: string }) => {
          const r = await api<{ items: TrainingOrg[] }>('/api/admin/content/organizations', { query: { type: 'training_org', q: keyWords || undefined, limit: 50 } });
          const opts = r.items.map((o) => ({ value: o.id, label: orgLabel(o) }));
          if (current && !opts.some((o) => o.value === current.id)) opts.unshift({ value: current.id, label: current.name });
          return [{ value: WISAL, label: 'Wisal (formation proposée par la plateforme)' }, ...opts];
        }}
        fieldProps={{ filterOption: false }}
        tooltip="La formation est publiée au nom de cet organisme ; ses administrateurs la retrouvent dans leur espace. Tapez une partie du nom pour chercher."
      />
      <ProFormText name="title" label="Titre" rules={[{ required: true, min: 5, max: 140 }]} />
      <ProFormTextArea name="summary" label="Résumé" rules={[{ required: true, min: 20, max: 300 }]} fieldProps={{ rows: 2, showCount: true, maxLength: 300 }} />
      <ProFormTextArea name="description" label="Programme détaillé" rules={[{ required: true, min: 50, max: 8000 }]} fieldProps={{ rows: 6, showCount: true, maxLength: 8000 }} />
      <ProFormSelect name="objectives" label="Objectifs pédagogiques" mode="tags" fieldProps={{ open: false, tokenSeparators: [';'] }} tooltip="Un objectif puis Entrée (12 au plus)." />
      <Row gutter={12}>
        <Col xs={24} md={12}>
          <ProFormSelect name="theme" label="Thème" options={opts(m?.themes)} rules={[{ required: true }]} />
        </Col>
        <Col xs={24} md={12}>
          <ProFormSelect name="audiences" label="Public" mode="multiple" options={opts(m?.audiences)} rules={[{ required: true }]} />
        </Col>
        <Col xs={24} md={8}>
          <ProFormSelect name="format" label="Format" options={opts(m?.formats)} rules={[{ required: true }]} />
        </Col>
        <Col xs={24} md={8}>
          <ProFormSelect name="level" allowClear={false} label="Niveau" options={opts(m?.levels)} />
        </Col>
        <Col xs={24} md={8}>
          <ProFormSelect name="language" allowClear={false} label="Langue" options={opts(m?.languages)} />
        </Col>
        <Col xs={24} md={8}>
          <ProFormDigit name="durationHours" label="Durée (heures)" min={1} max={500} fieldProps={{ precision: 0 }} />
        </Col>
        <Col xs={24} md={8}>
          <ProFormDigit name="elearningPrice" label="Prix e-learning (MAD)" min={0} max={1_000_000} fieldProps={{ precision: 0 }} tooltip="E-learning uniquement (0 = gratuit)." />
        </Col>
      </Row>
      <ProFormText name="elearningUrl" label="Lien d’accès e-learning (https)" tooltip="Communiqué aux seuls inscrits." />
      <ProForm.Item name="tags" label="Tags (spécialités, thèmes)" tooltip="Vocabulaire commun géré dans Contenus > Tags ; le thème choisi ajoute son tag automatiquement.">
        <TagSelect target="course" known={knownTags} data-testid="course-tags" />
      </ProForm.Item>
      <ProFormText name="trainers" label="Formateurs" rules={[{ max: 300 }]} />
      <ProFormText name="accreditation" label="Accréditation déclarée" rules={[{ max: 200 }]} tooltip="Déclarée par l’organisme, non vérifiée par Wisal." />
    </>
  );
}

/** Formulaire → corps de l'API : champs vides retirés, « Wisal » = organisme nul. */
function courseBody(v: Record<string, unknown>, forUpdate: boolean) {
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) {
    if (k === 'organizationId') out[k] = x === WISAL ? null : x;
    else if (x === undefined || x === '' || x === null) {
      if (forUpdate && ['durationHours', 'trainers', 'accreditation', 'elearningPrice', 'elearningUrl'].includes(k)) out[k] = null;
    } else out[k] = x;
  }
  return out;
}

const SESSION_LABELS = { startsAt: 'Début', endsAt: 'Fin', city: 'Ville', venue: 'Lieu', onlineUrl: 'Lien de la classe virtuelle', capacity: 'Places', price: 'Prix', registrationDeadline: 'Clôture des inscriptions' };
/** Session telle que l'API l'enregistre : dates en ISO, champ vide = `null`. */
const sessionFields = (s: Partial<Session>) => {
  const iso = (d?: string | null) => (d ? new Date(d).toISOString() : null);
  return { startsAt: iso(s.startsAt), endsAt: iso(s.endsAt), city: s.city || null, venue: s.venue || null, onlineUrl: s.onlineUrl || null, capacity: s.capacity ?? null, price: s.price, registrationDeadline: iso(s.registrationDeadline) };
};

function SessionForm({ courseId, initial, trigger, onDone }: { courseId: string; initial?: Session; trigger: React.ReactElement; onDone: () => void }) {
  const edit = useWholeEdit(initial && sessionFields(initial), SESSION_LABELS, onDone);
  const save = useAction(
    async (v: Record<string, unknown>) => {
      if (!initial) return api(`/api/admin/content/courses/${courseId}/sessions`, { body: Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && x !== '' && x !== null)) });
      const diff = await edit.merge(sessionFields(v as Partial<Session>), async () => sessionFields(stillThere((await api<CourseDetail>(`/api/admin/content/courses/${courseId}`)).sessions, initial.id)));
      if (!diff) return null;
      // Début, fin et clôture se contrôlent l'un par rapport à l'autre : ils partent ensemble
      const { startsAt, endsAt, registrationDeadline } = diff.merged;
      const dates = ['startsAt', 'endsAt', 'registrationDeadline'].some((k) => k in diff.changes) ? { startsAt, endsAt, registrationDeadline } : {};
      return api(`/api/admin/content/sessions/${initial.id}`, { method: 'PATCH', body: { ...dates, ...diff.changes } });
    },
    { success: (r) => (r === null ? NOTHING : 'Session enregistrée'), onSuccess: onDone, onError: edit.onError },
  );
  return (
    <ModalForm
      draftId={initial?.id ?? courseId}
      title={initial ? 'Modifier la session' : 'Nouvelle session'}
      trigger={trigger}
      onOpenChange={edit.onOpenChange}
      modalProps={{ destroyOnHidden: true }}
      // Dates envoyées en ISO (l'affichage JJ/MM/AAAA ne doit pas devenir la valeur transmise)
      dateFormatter={(d) => d.toISOString()}
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      initialValues={initial ? { ...initial, city: initial.city ?? undefined, venue: initial.venue ?? undefined, onlineUrl: initial.onlineUrl ?? undefined, capacity: initial.capacity ?? undefined, registrationDeadline: initial.registrationDeadline ?? undefined } : { price: 0 }}
      onFinish={(v: Record<string, unknown>) => saved(save.mutateAsync(v))}
    >
      <Row gutter={12}>
        <Col xs={24} md={12}>
          <ProFormDateTimePicker name="startsAt" label="Début" rules={[{ required: true }]} fieldProps={{ format: 'DD/MM/YYYY HH:mm', style: { width: '100%' } }} />
        </Col>
        <Col xs={24} md={12}>
          <ProFormDateTimePicker name="endsAt" label="Fin" rules={[{ required: true }]} fieldProps={{ format: 'DD/MM/YYYY HH:mm', style: { width: '100%' } }} />
        </Col>
        <Col xs={24} md={12}>
          <ProFormText name="city" label="Ville (présentiel)" />
        </Col>
        <Col xs={24} md={12}>
          <ProFormText name="venue" label="Lieu" />
        </Col>
      </Row>
      <ProFormText name="onlineUrl" label="Lien de la classe virtuelle (https)" />
      <Row gutter={12}>
        <Col xs={12} md={8}>
          <ProFormDigit name="price" label="Prix (MAD)" min={0} max={1_000_000} rules={[{ required: true }]} fieldProps={{ precision: 0 }} />
        </Col>
        <Col xs={12} md={8}>
          <ProFormDigit name="capacity" label="Places" min={1} max={10_000} fieldProps={{ precision: 0 }} />
        </Col>
        <Col xs={24} md={8}>
          <ProFormDateTimePicker name="registrationDeadline" label="Clôture des inscriptions" fieldProps={{ format: 'DD/MM/YYYY HH:mm', style: { width: '100%' } }} />
        </Col>
      </Row>
    </ModalForm>
  );
}

function Sessions({ c, onChange }: { c: CourseDetail; onChange: () => void }) {
  const { modal } = App.useApp();
  const cancel = useAction((v: { id: string; reason: string }) => api(`/api/admin/content/sessions/${v.id}/cancel`, { body: { reason: v.reason } }), { success: 'Session annulée : les inscrits sont prévenus', onSuccess: onChange });
  if (c.format === 'elearning') return <Alert type="info" showIcon title="E-learning : pas de session datée" description="Le lien d’accès et le prix se règlent dans la fiche." />;
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      <SessionForm courseId={c.id} trigger={<Button type="primary" data-testid="new-session">Nouvelle session</Button>} onDone={onChange} />
      <Table<Session>
        rowKey="id"
        size="small"
        pagination={false}
        dataSource={c.sessions}
        columns={[
          { title: 'Début', dataIndex: 'startsAt', render: (_, s) => fmtDateTime(s.startsAt) },
          { title: 'Lieu', render: (_, s) => [s.city, s.venue].filter(Boolean).join(' · ') || (s.onlineUrl ? 'En ligne' : '—') },
          { title: 'Prix', render: (_, s) => fmtMad(s.price) },
          { title: 'Places', render: (_, s) => `${s.seatsTaken} / ${s.capacity ?? '∞'}` },
          { title: 'Statut', render: (_, s) => (s.status === 'cancelled' ? <Tag color="error" title={s.cancelReason ?? ''}>Annulée</Tag> : <Tag color="success">Prévue</Tag>) },
          {
            title: '',
            render: (_, s) =>
              s.status === 'scheduled' ? (
                <Space>
                  <SessionForm courseId={c.id} initial={s} trigger={<a>Modifier</a>} onDone={onChange} />
                  <a
                    onClick={() => {
                      let reason = '';
                      modal.confirm({
                        title: 'Annuler cette session ?',
                        content: <Input.TextArea rows={2} placeholder="Motif envoyé aux inscrits (3 caractères au moins)" onChange={(e) => (reason = e.target.value)} />,
                        okText: 'Annuler la session',
                        cancelText: 'Retour',
                        okButtonProps: { danger: true },
                        onOk: () => cancel.mutateAsync({ id: s.id, reason: reason.trim() || 'Session annulée par l’équipe Wisal' }),
                      });
                    }}
                  >
                    Annuler
                  </a>
                </Space>
              ) : null,
          },
        ]}
      />
    </Space>
  );
}

function Publication({ c, onChange }: { c: CourseDetail; onChange: () => void }) {
  const { modal } = App.useApp();
  const trashConfirm = useTrashConfirm();
  const trashDays = useTrashDays();
  const [reason, setReason] = useState('');
  const seen = useSeenBeforePublish(['content-course', c.id], c, `/api/admin/content/courses/${c.id}`);
  const act = useAction(async (v: { action: string; reason?: string }) => {
    if (v.action === 'publish') await seen();
    return api(`/api/admin/content/courses/${c.id}/status`, { body: v });
  }, { success: (r) => `Statut : ${STATUS[(r as { status: string }).status]?.label ?? ''}`, onSuccess: onChange });
  const trash = useAction((r?: string) => api(`/api/admin/content/courses/${c.id}`, { method: 'DELETE', body: r ? { reason: r } : {} }), { success: 'Formation mise à la corbeille', onSuccess: onChange });
  const restore = useAction(() => api(`/api/admin/content/courses/${c.id}/restore`, { body: {} }), { success: 'Formation restaurée', onSuccess: onChange });
  if (c.trash)
    return (
      <Space orientation="vertical" style={{ width: '100%' }}>
        <Alert type="warning" showIcon title={`Dans la corbeille depuis le ${fmtDateTime(c.trash.deletedAt)}`} description={`Suppression définitive le ${fmtDate(c.trash.purgeAfter)}.${c.trash.reason ? ` Motif : ${c.trash.reason}` : ''}`} />
        <Button type="primary" loading={restore.isPending} onClick={() => restore.mutate()} data-testid="restore">
          Restaurer
        </Button>
      </Space>
    );
  return (
    <Space orientation="vertical" style={{ width: '100%' }} size="middle">
      <Descriptions size="small" column={1} bordered items={[{ key: 's', label: 'Statut', children: <Tag color={STATUS[c.status]?.color}>{STATUS[c.status]?.label ?? c.status}</Tag> }, { key: 'i', label: 'Inscriptions', children: c.registrations }, ...(c.rejectionReason ? [{ key: 'r', label: 'Correction demandée', children: c.rejectionReason }] : [])]} />
      {c.status === 'published' && (
        <a href={publicUrl('academy', c.slug)} target="_blank" rel="noreferrer" data-testid="public-link">
          Voir sur le site
        </a>
      )}
      <Space wrap>
        {c.status !== 'published' && (
          <Button type="primary" loading={act.isPending} onClick={() => act.mutate({ action: 'publish' })} data-testid="publish">
            Publier
          </Button>
        )}
        {['published', 'pending_review'].includes(c.status) && (
          <Button onClick={() => modal.confirm({ title: 'Retirer cette formation du site ?', content: 'Elle repasse en brouillon ; les inscriptions existantes sont conservées.', okText: 'Retirer', cancelText: 'Annuler', onOk: () => act.mutateAsync({ action: 'unpublish' }) })} data-testid="unpublish">
            Retirer du site
          </Button>
        )}
        {c.status !== 'archived' && <Button onClick={() => modal.confirm({ title: 'Archiver cette formation ?', okText: 'Archiver', cancelText: 'Annuler', onOk: () => act.mutateAsync({ action: 'archive' }) })}>Archiver</Button>}
        <Button danger onClick={() => trashConfirm(c.title, c.impact.registrations ? `${c.impact.registrations} inscription(s) conservée(s) pendant ${trashDuration(trashDays)}.` : null, (r) => trash.mutateAsync(r))} data-testid="trash">
          Mettre à la corbeille
        </Button>
      </Space>
      {c.status !== 'archived' && (
        <Space.Compact style={{ width: '100%' }}>
          <Input placeholder="Ce que l’organisme doit corriger" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
          <Button disabled={reason.trim().length < 3} onClick={() => act.mutate({ action: 'request_changes', reason: reason.trim() })}>
            Demander une correction
          </Button>
        </Space.Compact>
      )}
    </Space>
  );
}

const COURSE_FIELDS = ['organizationId', 'tags', 'title', 'summary', 'description', 'objectives', 'theme', 'audiences', 'level', 'format', 'language', 'durationHours', 'trainers', 'accreditation', 'elearningPrice', 'elearningUrl'];
const courseInitial = (c: CourseDetail) => ({ ...c, tags: c.tags.map((t) => t.slug), organizationId: c.organizationId ?? WISAL, durationHours: c.durationHours ?? undefined, trainers: c.trainers ?? undefined, accreditation: c.accreditation ?? undefined, elearningPrice: c.elearningPrice ?? undefined, elearningUrl: c.elearningUrl ?? undefined });

export function CourseEditor({ id, onChanged }: { id: string; onChanged: () => void }) {
  const qc = useQueryClient();
  const res = useQuery({ queryKey: ['content-course', id], queryFn: () => api<CourseDetail>(`/api/admin/content/courses/${id}`) });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['content-course', id] });
    void qc.invalidateQueries({ queryKey: ['content-history', 'academy_course', id] });
    onChanged();
  };
  const edit = useAction(
    async (onto: OntoFresh) => {
      const now = await api<CourseDetail>(`/api/admin/content/courses/${id}`);
      const before = courseInitial(now);
      const after = onto(before, () => qc.setQueryData(['content-course', id], now));
      const pick = (c: object) => Object.fromEntries(COURSE_FIELDS.map((k) => [k, (c as Record<string, unknown>)[k]]));
      const body = after ? courseBody(changedFields(pick(before), pick(after)), true) : {};
      return Object.keys(body).length ? api(`/api/admin/content/courses/${id}`, { method: 'PATCH', body }) : null;
    },
    { success: (r) => (r === null ? NOTHING : 'Formation enregistrée'), onSuccess: refresh },
  );
  const meta = useMeta().data;
  const [form] = Form.useForm();
  const kept = useKeptForm(form, id, res.data && courseInitial(res.data));
  if (res.isPending) return <Typography.Text>Chargement…</Typography.Text>;
  // Relecture en échec après un premier chargement : la fiche et la saisie restent
  if (res.isError && !res.data) return <Alert type="error" title={explain(res.error)} />;
  const c = res.data;
  return (
    <Tabs
      items={[
        {
          key: 'fiche',
          label: 'Fiche',
          children: (
            <>
            {kept.notice({ theme: meta?.themes, audiences: meta?.audiences, level: meta?.levels, format: meta?.formats, language: meta?.languages, organizationId: { [WISAL]: 'Wisal', ...(c.organizationId ? { [c.organizationId]: c.organizationName } : {}) }, tags: Object.fromEntries(c.tags.map((t) => [t.slug, t.label])) })}
            <ProForm
              form={form}
              initialValues={courseInitial(c)}
              submitter={{ searchConfig: { submitText: 'Enregistrer' }, resetButtonProps: false }}
              onFinish={() => kept.save(edit.mutateAsync(kept.edit()))}
            >
              <CourseFields current={c.organizationId ? { id: c.organizationId, name: c.organizationName } : null} knownTags={c.tags} />
            </ProForm>
            </>
          ),
        },
        { key: 'sessions', label: `Sessions (${c.sessions.length})`, children: <Sessions c={c} onChange={refresh} /> },
        { key: 'publication', label: 'Publication', children: <Publication c={c} onChange={refresh} /> },
        { key: 'historique', label: 'Historique', children: <History targetType="academy_course" targetId={c.id} /> },
      ]}
    />
  );
}

export function CourseCreate({ onCreated }: { onCreated: (id: string) => void }) {
  const create = useAction((body: Record<string, unknown>) => api<{ id: string }>('/api/admin/content/courses', { body }), { success: 'Formation créée : ajoutez une session puis publiez-la.', onSuccess: (r) => { removeDraft('creation'); onCreated(r.id); } });
  return (
    <ProForm
      submitter={{ searchConfig: { submitText: 'Créer en brouillon' }, resetButtonProps: false }}
      initialValues={{ level: 'all', language: 'fr', format: 'in_person' }}
      onFinish={(v) => saved(create.mutateAsync(courseBody(v as Record<string, unknown>, false)))}
    >
      <KeepDraft id="creation" label="Nouvelle formation" />
      <CourseFields />
    </ProForm>
  );
}

/** Formations : toutes, avec création au nom d'un organisme, fiche, sessions, publication, corbeille, export, actions groupées. */
export function ContentCourses() {
  const runBulk = useBulk();
  const meta = useMeta();
  const ref = useRef<ActionType>(null);
  const csv = useCsvDownload();
  const [view, setView] = useState<'exclude' | 'only'>('exclude');
  const [status, setStatus] = useState<string | undefined>();
  const [format, setFormat] = useState<string | undefined>();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  /** Lignes cochées, telles qu'affichées : relues avant de publier. */
  const [rows, setRows] = useState<CourseRow[]>([]);
  const filters = { status, format, q: q || undefined, trash: view };
  const reload = () => ref.current?.reload();
  const bulk = (action: 'publish' | 'unpublish' | 'archive' | 'trash' | 'restore', label: string) =>
    runBulk({
      title: `${label} ${selected.length} formation(s) ?`,
      okText: label,
      danger: action === 'trash',
      check: action === 'publish' ? () => rowsSeen(rows, '/api/admin/content/courses') : undefined,
      path: '/api/admin/content/courses/bulk',
      body: () => ({ ids: selected, action }),
      onDone: () => {
        setSelected([]);
        reload();
      },
    });
  return (
    <>
      <SelectedBar count={selected.length} onClear={() => setSelected([])}>
        {view === 'only' ? (
          <Button size="small" onClick={() => bulk('restore', 'Restaurer')}>
            Restaurer
          </Button>
        ) : (
          <>
            <Button size="small" onClick={() => bulk('publish', 'Publier')}>
              Publier
            </Button>
            <Button size="small" onClick={() => bulk('unpublish', 'Retirer du site')}>
              Retirer du site
            </Button>
            <Button size="small" onClick={() => bulk('archive', 'Archiver')}>
              Archiver
            </Button>
            <Button size="small" danger onClick={() => bulk('trash', 'Mettre à la corbeille')}>
              Mettre à la corbeille
            </Button>
          </>
        )}
      </SelectedBar>
      <ProTable<CourseRow>
        actionRef={ref}
        rowKey="id"
        search={false}
        headerTitle="Toutes les formations"
        options={{ reload: true, density: false, setting: false }}
        params={filters}
        rowSelection={{ selectedRowKeys: selected, onChange: (k, r) => { setSelected(k as string[]); setRows(r.filter(Boolean)); } }}
        tableAlertRender={false}
        toolBarRender={() => [
          <Segmented key="v" value={view} onChange={(v) => { setView(v as typeof view); setSelected([]); }} options={[{ value: 'exclude', label: 'Formations' }, { value: 'only', label: 'Corbeille' }]} />,
          <Button key="csv" loading={csv.loading} onClick={() => csv.download('/api/admin/content/courses/export.csv', filters, 'formations.csv')}>
            Exporter (CSV)
          </Button>,
          <Button key="n" type="primary" onClick={() => setOpen('new')} data-testid="new-course">
            Nouvelle formation
          </Button>,
        ]}
        toolbar={{
          filter: (
            <Space wrap>
              <Input.Search allowClear placeholder="Titre de la formation" style={{ width: 240 }} onSearch={(v) => setQ(v.trim())} />
              <Select allowClear placeholder="Statut" style={{ width: 150 }} value={status} onChange={setStatus} options={opts(Object.fromEntries(Object.entries(STATUS).map(([k, s]) => [k, s.label])))} />
              <Select allowClear placeholder="Format" style={{ width: 170 }} value={format} onChange={setFormat} options={opts(meta.data?.formats)} />
            </Space>
          ),
        }}
        request={async (params) => {
          const pageSize = params.pageSize ?? 20;
          const r = await api<{ items: CourseRow[]; total: number }>('/api/admin/content/courses', { query: { ...filters, limit: pageSize, offset: ((params.current ?? 1) - 1) * pageSize } });
          return { data: r.items, total: r.total, success: true };
        }}
        pagination={{ defaultPageSize: 20, showSizeChanger: true, pageSizeOptions: [20, 50, 100], showTotal: (t) => `${t} formation(s)` }}
        onRow={(c) => ({ onClick: () => setOpen(c.id), style: { cursor: 'pointer' } })}
        columns={[
          { title: 'Formation', dataIndex: 'title', ellipsis: true, render: (_, c) => <a>{c.title}</a> },
          { title: 'Organisme', dataIndex: 'organizationName', width: 200, ellipsis: true },
          { title: 'Format', dataIndex: 'format', width: 140, render: (_, c) => meta.data?.formats[c.format] ?? c.format },
          { title: 'Sessions à venir', dataIndex: 'upcomingSessions', width: 130 },
          { title: 'Statut', dataIndex: 'status', width: 120, render: (_, c) => (c.trashId ? <Tag color="error">Corbeille</Tag> : <Tag color={STATUS[c.status]?.color}>{STATUS[c.status]?.label ?? c.status}</Tag>) },
          { title: 'Mise à jour', dataIndex: 'updatedAt', width: 140, render: (_, c) => fmtDateTime(c.updatedAt) },
        ]}
      />
      <Drawer open={open !== null} onClose={() => setOpen(null)} size={760} title={open === 'new' ? 'Nouvelle formation' : 'Formation'} destroyOnHidden>
        {open === 'new' && (
          <CourseCreate
            onCreated={(id) => {
              reload();
              setOpen(id);
            }}
          />
        )}
        {open && open !== 'new' && <CourseEditor id={open} onChanged={reload} />}
      </Drawer>
    </>
  );
}
