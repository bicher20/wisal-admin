'use client';

import { TagSelect } from '@/components/tags/tag-select';
import { ProFormDigit, ProFormSelect, ProFormText, ProFormTextArea, type ActionType } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Descriptions, Drawer, Form, Image, Input, Segmented, Space, Table, Tabs, Tag, Timeline, Typography, Upload } from 'antd';
import { Select } from '@/components/select';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { LeadConsentsOf } from '@/components/crm/consents';
import { QueryState } from '@/components/query-state';
import { ChangedNotice, ReviewPhotos, type ReviewPhoto } from '@/components/review-photos';
import { api, ApiError, apiWithNewFields, explain } from '@/lib/api';
import { differences, refuseUnseen, stillThere } from '@/lib/changes';
import { env } from '@/lib/env';
import { fmtDateTime, fmtMad } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { allowedTabs } from '@/lib/permissions';
import { useCan } from '@/lib/session';
import { ExampleTag } from '@/components/example-tag';
import { ContentPros } from '@/components/content/content-pros';
import { ModalForm } from '@/components/keep-draft';

const RUBRIC = { design: 'Aménagement', build: 'Travaux' } as const;
type Rubric = keyof typeof RUBRIC;
const PROJECT_STATUS: Record<string, { label: string; color: string }> = {
  received: { label: 'Reçue', color: 'gold' },
  forwarded: { label: 'Transmise', color: 'blue' },
  quoted: { label: 'Devis reçus', color: 'geekblue' },
  in_progress: { label: 'En cours', color: 'cyan' },
  completed: { label: 'Terminée', color: 'success' },
  cancelled: { label: 'Annulée', color: 'default' },
};
const PROFILE_STATUS: Record<string, { label: string; color: string }> = {
  pending: { label: 'À modérer', color: 'gold' },
  published: { label: 'Publiée', color: 'success' },
  rejected: { label: 'À corriger', color: 'error' },
  suspended: { label: 'Suspendue', color: 'default' },
  draft: { label: 'Brouillon', color: 'default' },
};

type Project = { id: string; leadId: string; reference: string; rubric: Rubric; city: string; details: Record<string, unknown>; status: string; createdAt: string; wishedProfileIds: string[] | null };
type ProjectDetail = Project & {
  partnerConsent: boolean;
  /** Absent des API d'avant les accords nommés (24/12/2026). */
  generalConsentAt?: string | null;
  events: { id: string; type: string; note: string | null; createdAt: string }[];
  forwards: { forwardId: string; forwardStatus: string; profileSlug: string; proName: string; verified: boolean; quoteId: string | null; amountMad: number | null; delayWeeks: number | null; quotedAt: string | null; /** Accord du client pour ce professionnel. */ consentAt?: string | null }[];
  documents: { id: string; filename: string }[];
};
type Candidate = { id: string; slug: string; name: string; verified: boolean; headline: string; cities: string[]; services: string[] };
type Profile = { id: string; slug: string; organizationName: string; verified: boolean; rubrics: Rubric[]; headline: string; description: string; cities: string[]; services: string[]; status: string; rejectionReason: string | null; submittedAt: string | null; website: string | null; yearsExperience: number | null; dentalProjectsCount: number | null; priceMinMad?: number | null; priceMaxMad?: number | null; priceUnit?: string | null; photos?: ReviewPhoto[]; updatedAt?: string };
type Inspiration = { id: string; slug: string; rubric: Rubric; title: string; description: string; tags: string[]; profileId: string | null; image: { large: string; small: string } | null; status: 'draft' | 'published'; position: number };

const FORWARD_STATUS: Record<string, string> = { sent: 'Envoyée', viewed: 'Vue', quoted: 'Devis envoyé', declined: 'Déclinée' };
// Libellés repris de l'API (designbuild.schema.ts) pour afficher le brief en français
const SERVICES: Record<string, string> = {
  space_planning: 'Plan d’aménagement et circulation',
  interior_design: 'Architecture intérieure',
  sterilization_room: 'Salle de stérilisation',
  radiology_room: 'Salle de radiologie',
  furniture: 'Mobilier sur mesure',
  lighting: 'Éclairage',
  signage: 'Signalétique et identité',
  permits: 'Dossiers administratifs',
  project_management: 'Suivi de chantier',
  '3d_rendering': 'Rendus 3D',
  dental_plumbing: 'Plomberie dentaire',
  electricity: 'Électricité et courants faibles',
  radiation_protection: 'Radioprotection',
  hvac: 'Climatisation et ventilation',
  joinery: 'Menuiserie et agencement',
  flooring: 'Sols et revêtements',
  painting: 'Peinture et finitions',
  partitions: 'Cloisons et faux plafonds',
  compressed_air: 'Air comprimé',
  turnkey: 'Clé en main (tous corps d’état)',
};
const VALUES: Record<string, string> = {
  asap: 'Dès que possible',
  within_3_months: 'Dans les 3 mois',
  within_6_months: 'Dans les 6 mois',
  later: 'Plus tard',
  found_on_wisal: 'Local trouvé sur Wisal',
  found_elsewhere: 'Local trouvé ailleurs',
  searching: 'Cherche encore un local',
  existing_cabinet: 'Cabinet existant à réaménager',
  ...SERVICES,
};
const DETAIL_LABELS: Record<string, string> = {
  surfaceM2: 'Surface (m²)',
  chairs: 'Fauteuils',
  budgetMad: 'Budget',
  timeline: 'Délai',
  premises: 'Local',
  services: 'Prestations',
  trades: 'Corps de métier',
  needsRadiology: 'Salle de radiologie',
  hasPlans: 'Plans disponibles',
};
const detailValue = (k: string, v: unknown): string => {
  if (typeof v === 'boolean') return v ? 'Oui' : 'Non';
  if (k === 'budgetMad' && typeof v === 'number') return fmtMad(v);
  if (Array.isArray(v)) return v.map((x) => VALUES[String(x)] ?? String(x)).join(', ') || '—';
  if (typeof v === 'object' && v !== null) return JSON.stringify(v);
  return VALUES[String(v)] ?? String(v);
};

/** Choix des professionnels destinataires : fiches publiées de la rubrique, plafond de transmissions réglable (Paramètres). */
function Forward({ p, already, onDone }: { p: ProjectDetail; already: number; onDone: () => void }) {
  const [q, setQ] = useState('');
  const [city, setCity] = useState(p.city);
  const [ids, setIds] = useState<string[]>(p.wishedProfileIds ?? []);
  const [note, setNote] = useState('');
  const settings = useQuery({ queryKey: ['settings'], retry: false, queryFn: () => api<Record<string, unknown>>('/api/admin/settings') });
  const max = typeof settings.data?.['designbuild.maxForwards'] === 'number' ? (settings.data['designbuild.maxForwards'] as number) : 3;
  const cands = useQuery({ queryKey: ['db-candidates', p.rubric, city, q], queryFn: () => api<{ items: Candidate[] }>('/api/admin/designbuild/candidates', { query: { rubric: p.rubric, city, q, perPage: 48 } }) });
  const forward = useAction(() => api<{ items: unknown[] }>(`/api/admin/designbuild/projects/${p.id}/forward`, { body: { profileIds: ids, ...(note.trim() ? { noteToPro: note.trim() } : {}) } }), {
    success: (r) => (r.items.length ? `Demande transmise à ${r.items.length} professionnel(s)` : 'Déjà transmise à ces professionnels'),
    onSuccess: onDone,
  });
  const left = Math.max(0, max - already);
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      <Typography.Text type="secondary">
        {already} transmission(s) sur {max} autorisées. {p.generalConsentAt !== undefined ? 'Un professionnel ne lit les coordonnées, le message et les pièces qu’avec l’accord du client pour lui. Sinon, son accord lui est demandé à la transmission.' : p.partnerConsent ? 'Le demandeur accepte que ses coordonnées soient partagées.' : 'Sans consentement : les professionnels voient la demande sans les coordonnées.'}
      </Typography.Text>
      <Space.Compact style={{ width: '100%' }}>
        <Input placeholder="Ville" value={city} onChange={(e) => setCity(e.target.value)} style={{ width: 160 }} />
        <Input.Search placeholder="Rechercher un professionnel" allowClear onSearch={setQ} />
      </Space.Compact>
      <QueryState isPending={cands.isPending} error={cands.error} rows={3}>
        <Table<Candidate>
          rowKey="id"
          size="small"
          pagination={false}
          scroll={{ y: 260 }}
          dataSource={cands.data?.items ?? []}
          rowSelection={{ selectedRowKeys: ids, onChange: (k) => setIds((k as string[]).slice(0, left || k.length)), getCheckboxProps: (c) => ({ disabled: p.forwards.some((f) => f.profileSlug === c.slug) }) }}
          columns={[
            { title: 'Professionnel', render: (_, c) => <Space>{c.name}{c.verified && <Tag color="success">Vérifié</Tag>}{(p.wishedProfileIds ?? []).includes(c.id) && <Tag color="blue">Souhaité</Tag>}</Space> },
            { title: 'Villes', render: (_, c) => c.cities.slice(0, 3).join(', ') },
          ]}
        />
      </QueryState>
      <Input.TextArea rows={2} maxLength={1000} showCount placeholder="Note pour les professionnels (facultatif)" value={note} onChange={(e) => setNote(e.target.value)} />
      <Button type="primary" block disabled={ids.length === 0 || ids.length > left} loading={forward.isPending} onClick={() => forward.mutate()}>
        Transmettre à {ids.length} professionnel(s)
      </Button>
      {ids.length > left && <Alert type="warning" showIcon title={`Plafond atteint : ${left} transmission(s) restante(s).`} />}
    </Space>
  );
}

function ProjectPanel({ id, onChanged }: { id: string; onChanged: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['db-project', id], queryFn: () => api<ProjectDetail>(`/api/admin/designbuild/projects/${id}`) });
  const named = q.data?.generalConsentAt !== undefined;
  const [note, setNote] = useState('');
  const setStatus = useAction((status: 'in_progress' | 'completed' | 'cancelled') => api(`/api/admin/designbuild/projects/${id}/status`, { body: { status, ...(note.trim() ? { note: note.trim() } : {}) } }), {
    success: 'Statut mis à jour',
    invalidate: [['db-project', id]],
    onSuccess: onChanged,
  });
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      {q.data && (
        <Space orientation="vertical" size="large" style={{ width: '100%' }}>
          <Descriptions
            bordered
            size="small"
            column={1}
            items={[
              { key: 'r', label: 'Référence', children: <Space><Typography.Text code>{q.data.reference}</Typography.Text><Link href={`/crm/leads/${q.data.leadId}`}>Ouvrir dans le CRM</Link></Space> },
              { key: 'ru', label: 'Rubrique', children: RUBRIC[q.data.rubric] },
              { key: 'c', label: 'Ville', children: q.data.city },
              { key: 's', label: 'Statut', children: <Tag color={PROJECT_STATUS[q.data.status]?.color}>{PROJECT_STATUS[q.data.status]?.label ?? q.data.status}</Tag> },
              ...Object.entries(q.data.details ?? {}).map(([k, v]) => ({ key: `d-${k}`, label: DETAIL_LABELS[k] ?? k, children: detailValue(k, v) })),
              { key: 'doc', label: 'Pièces jointes', children: q.data.documents.length ? q.data.documents.map((d) => d.filename).join(', ') : '—' },
            ]}
          />
          <div>
            <Typography.Title level={5}>Professionnels sollicités</Typography.Title>
            <Table
              rowKey="forwardId"
              size="small"
              pagination={false}
              dataSource={q.data.forwards}
              locale={{ emptyText: 'Aucune transmission' }}
              columns={[
                { title: 'Professionnel', render: (_, f) => <Space>{f.proName}{f.verified && <Tag color="success">Vérifié</Tag>}</Space> },
                { title: 'Suivi', render: (_, f) => FORWARD_STATUS[f.forwardStatus] ?? f.forwardStatus },
                ...(named ? [{ title: 'Accord du client', render: (_: unknown, f: ProjectDetail['forwards'][number]) => (f.consentAt ? <Tag color="success">Le {fmtDateTime(f.consentAt)}</Tag> : <Tag>Pas d’accord en cours</Tag>) }] : []),
                { title: 'Devis', render: (_, f) => (f.quoteId ? `${fmtMad(f.amountMad)}${f.delayWeeks ? ` · ${f.delayWeeks} sem.` : ''}` : '—') },
              ]}
            />
          </div>
          {named && (
            <div>
              <Typography.Title level={5}>Accords du client</Typography.Title>
              <LeadConsentsOf leadId={q.data.leadId} />
            </div>
          )}
          {!['completed', 'cancelled'].includes(q.data.status) && (
            <div>
              <Typography.Title level={5}>Transmettre</Typography.Title>
              <Forward p={q.data} already={q.data.forwards.length} onDone={() => { void q.refetch(); void qc.invalidateQueries({ queryKey: ['leads', q.data.leadId] }); onChanged(); }} />
            </div>
          )}
          {!['completed', 'cancelled'].includes(q.data.status) && (
            <Space orientation="vertical" style={{ width: '100%' }}>
              <Typography.Title level={5}>Suivi du projet</Typography.Title>
              <Input.TextArea rows={2} maxLength={1000} placeholder="Note visible par le demandeur (facultatif)" value={note} onChange={(e) => setNote(e.target.value)} />
              <Space wrap>
                <Button onClick={() => setStatus.mutate('in_progress')} loading={setStatus.isPending}>Projet en cours</Button>
                <Button onClick={() => setStatus.mutate('completed')} loading={setStatus.isPending}>Projet terminé</Button>
                <Button danger onClick={() => setStatus.mutate('cancelled')} loading={setStatus.isPending}>Annuler la demande</Button>
              </Space>
            </Space>
          )}
          <Timeline items={q.data.events.map((e) => ({ content: <><Typography.Text strong>{PROJECT_STATUS[e.type]?.label ?? e.type}</Typography.Text> — {fmtDateTime(e.createdAt)}{e.note && <div>{e.note}</div>}</> }))} />
        </Space>
      )}
    </QueryState>
  );
}

function Projects() {
  const ref = useRef<ActionType>(null);
  const [rubric, setRubric] = useState<Rubric | undefined>();
  const [status, setStatus] = useState<string | undefined>('received');
  const [open, setOpen] = useState<Project | null>(null);
  return (
    <>
      <ProTable<Project>
        actionRef={ref}
        rowKey="id"
        search={false}
        options={{ reload: true, density: false, setting: false }}
        params={{ rubric, status }}
        headerTitle="Demandes de projet"
        toolBarRender={() => [
          <Select key="r" allowClear aria-label="Rubrique" placeholder="Les deux rubriques" style={{ width: 150 }} value={rubric} onChange={setRubric} options={Object.entries(RUBRIC).map(([value, label]) => ({ value, label }))} />,
          <Select key="s" allowClear aria-label="Statut" placeholder="Tous les statuts" style={{ width: 170 }} value={status} onChange={setStatus} options={Object.entries(PROJECT_STATUS).map(([value, s]) => ({ value, label: s.label }))} />,
        ]}
        request={async (params) => {
          const r = await api<{ items: Project[]; total: number }>('/api/admin/designbuild/projects', { query: { rubric, status, page: params.current ?? 1, perPage: params.pageSize ?? 20 } });
          return { data: r.items, success: true, total: r.total };
        }}
        pagination={{ pageSize: 20, showSizeChanger: false }}
        onRow={(p) => ({ onClick: () => setOpen(p), style: { cursor: 'pointer' } })}
        columns={[
          { title: 'Référence', dataIndex: 'reference', width: 140, render: (_, p) => <a>{p.reference}</a> },
          { title: 'Rubrique', dataIndex: 'rubric', width: 100, render: (_, p) => RUBRIC[p.rubric] },
          { title: 'Ville', dataIndex: 'city', width: 140 },
          { title: 'Statut', dataIndex: 'status', width: 130, render: (_, p) => <Tag color={PROJECT_STATUS[p.status]?.color}>{PROJECT_STATUS[p.status]?.label ?? p.status}</Tag> },
          { title: 'Reçue le', dataIndex: 'createdAt', width: 160, render: (_, p) => fmtDateTime(p.createdAt) },
        ]}
      />
      <Drawer open={!!open} onClose={() => setOpen(null)} size={720} title={open ? `Demande ${open.reference}` : ''} destroyOnHidden>
        {open && <ProjectPanel id={open.id} onChanged={() => ref.current?.reload()} />}
      </Drawer>
    </>
  );
}

/** Tout ce que le site publie d'une fiche (API : `publicProfile` et `getPublicPro`), montré ici : si l'un change, il est à relire. */
const PROFILE_LABELS = { organizationName: 'Structure', verified: 'Vérification', rubrics: 'Rubriques', cities: 'Villes', services: 'Prestations', yearsExperience: 'Expérience', dentalProjectsCount: 'Projets dentaires', tarif: 'Tarif', website: 'Site', headline: 'Accroche', description: 'Présentation', photos: 'Photos' };

/** Champs changés entre deux versions. Seule la date a bougé : ce que l'écran ne montre pas a changé, à signaler aussi. */
function profileChanges(shown: Profile, now: Profile): string[] {
  const view = (p: Profile) => ({ ...p, tarif: [p.priceMinMad, p.priceMaxMad, p.priceUnit] });
  const labels = differences(view(shown), view(now), PROFILE_LABELS);
  return labels.length || shown.updatedAt === now.updatedAt ? labels : ['une information non affichée ici'];
}

/** « 1 000 MAD à 3 000 MAD par m² », comme sur le site. */
function priceText(p: Profile, units: Record<string, string> = {}): string {
  const prices = [...new Set([p.priceMinMad, p.priceMaxMad].filter((x) => x != null))].map((x) => fmtMad(x));
  if (!prices.length) return 'Non indiqué';
  const text = prices.length === 2 ? prices.join(' à ') : p.priceMinMad == null ? `Jusqu’à ${prices[0]}` : p.priceMaxMad == null ? `À partir de ${prices[0]}` : prices[0]!;
  return p.priceUnit ? `${text} ${units[p.priceUnit] ?? p.priceUnit}` : text;
}

/** Fiche relue dans sa file (l'API n'en donne pas une seule à la modération), ou null si elle n'y est plus. */
async function readProfile(p: Profile): Promise<Profile | null> {
  for (let page = 1; ; page++) {
    const r = await api<{ items: Profile[]; total: number }>('/api/admin/designbuild/profiles', { query: { status: p.status, page, perPage: 100 } });
    const found = r.items.find((x) => x.id === p.id);
    if (found) return found;
    if (!r.items.length || page * 100 >= r.total) return null;
  }
}

function ProfileModeration({ p: opened, onDone }: { p: Profile; onDone: () => void }) {
  const { message } = App.useApp();
  const units = useQuery({ queryKey: ['pros-meta'], staleTime: 3600_000, queryFn: () => api<{ priceUnits: Record<string, string> }>('/api/pros/meta') }).data?.priceUnits;
  const [reason, setReason] = useState('');
  const [p, setShown] = useState(opened);
  const [changed, setChanged] = useState<string[]>([]);
  const show = (now: Profile) => {
    const labels = profileChanges(p, now);
    setChanged(labels.length ? labels : ['une information non affichée ici']);
    setShown(now);
  };
  const gone = () => {
    void message.warning('Rien n’a été publié : cette fiche n’est plus dans cette file, elle a été modifiée ou traitée entre-temps.', 6);
    onDone();
  };
  const moderate = useAction(
    async (v: { decision: 'approve' | 'reject' | 'suspend'; reason?: string }) => {
      if (v.decision === 'approve') {
        // Relue juste avant : une photo ajoutée depuis l'affichage ne se publie pas sans avoir été vue
        const now = await readProfile(p);
        if (!now || profileChanges(p, now).length) throw new ApiError(409, 'PROFILE_CHANGED', 'Fiche modifiée depuis son affichage.');
      }
      // Version affichée, contrôlée par l'API quand elle connaîtra ce champ ; en attendant, envoi sans lui
      return apiWithNewFields(`/api/admin/designbuild/profiles/${p.id}/moderate`, { body: { ...v, updatedAt: p.updatedAt } }, ['updatedAt']);
    },
    {
      success: 'Décision enregistrée',
      onSuccess: onDone,
      onError: (e) => {
        if (!(e instanceof ApiError) || e.code !== 'PROFILE_CHANGED') return false;
        void readProfile(p).then((now) => (now ? show(now) : gone()), (err: unknown) => void message.error(explain(err)));
        return true;
      },
    },
  );
  const seen = new Set(opened.photos?.map((ph) => ph.id));
  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      <ChangedNotice labels={changed} />
      <Descriptions
        bordered
        size="small"
        column={1}
        items={[
          { key: 'o', label: 'Structure', children: <Space>{p.organizationName}{p.verified ? <Tag color="success">Vérifiée</Tag> : <Tag color="warning">Non vérifiée</Tag>}</Space> },
          { key: 'r', label: 'Rubriques', children: p.rubrics.map((r) => RUBRIC[r]).join(', ') },
          { key: 'c', label: 'Villes', children: p.cities.join(', ') },
          { key: 's', label: 'Prestations', children: p.services.map((x) => SERVICES[x] ?? x).join(', ') || '—' },
          { key: 'y', label: 'Expérience', children: [p.yearsExperience && `${p.yearsExperience} ans`, p.dentalProjectsCount && `${p.dentalProjectsCount} projets dentaires`].filter(Boolean).join(' · ') || '—' },
          { key: 't', label: 'Tarif', children: priceText(p, units) },
          { key: 'w', label: 'Site', children: p.website ?? '—' },
          ...(p.rejectionReason ? [{ key: 'x', label: 'Dernier motif', children: p.rejectionReason }] : []),
        ]}
      />
      <div>
        <Typography.Title level={5}>{p.headline}</Typography.Title>
        <Typography.Paragraph style={{ whiteSpace: 'pre-line' }}>{p.description}</Typography.Paragraph>
      </div>
      {p.photos ? (
        <ReviewPhotos photos={p.photos} of="du professionnel" fresh={new Set(p.photos.filter((ph) => !seen.has(ph.id)).map((ph) => ph.id))} />
      ) : (
        <Alert type="error" showIcon title="Photos non chargées" description="Elles doivent être vues avant de publier la fiche. Rechargez la page." />
      )}
      {p.status === 'published' && <a href={`${env.NEXT_PUBLIC_SITE_URL}/${p.rubrics[0]}/pro/${p.slug}`} target="_blank" rel="noreferrer">Voir la fiche publique</a>}
      <Space orientation="vertical" style={{ width: '100%' }}>
        {p.status !== 'published' && (
          <Button type="primary" block disabled={!p.photos} loading={moderate.isPending} onClick={() => moderate.mutate({ decision: 'approve' })}>
            Publier la fiche
          </Button>
        )}
        <Input.TextArea rows={3} maxLength={500} showCount placeholder="Motif (envoyé au professionnel)" value={reason} onChange={(e) => setReason(e.target.value)} />
        <Space>
          {p.status !== 'rejected' && <Button danger disabled={!reason.trim()} loading={moderate.isPending} onClick={() => moderate.mutate({ decision: 'reject', reason: reason.trim() })}>Demander des corrections</Button>}
          {p.status === 'published' && <Button danger disabled={!reason.trim()} loading={moderate.isPending} onClick={() => moderate.mutate({ decision: 'suspend', reason: reason.trim() })}>Suspendre</Button>}
        </Space>
      </Space>
    </Space>
  );
}

function Profiles() {
  const ref = useRef<ActionType>(null);
  const [status, setStatus] = useState('pending');
  const [open, setOpen] = useState<Profile | null>(null);
  return (
    <>
      <ProTable<Profile>
        actionRef={ref}
        rowKey="id"
        search={false}
        options={{ reload: true, density: false, setting: false }}
        params={{ status }}
        headerTitle="Fiches des professionnels (architectes, designers, entreprises)"
        toolBarRender={() => [<Segmented key="s" value={status} onChange={(v) => setStatus(String(v))} options={Object.entries(PROFILE_STATUS).map(([value, s]) => ({ value, label: s.label }))} />]}
        request={async (params) => {
          const r = await api<{ items: Profile[]; total: number }>('/api/admin/designbuild/profiles', { query: { status, page: params.current ?? 1, perPage: params.pageSize ?? 20 } });
          return { data: r.items, success: true, total: r.total };
        }}
        pagination={{ pageSize: 20, showSizeChanger: false }}
        onRow={(p) => ({ onClick: () => setOpen(p), style: { cursor: 'pointer' } })}
        columns={[
          { title: 'Structure', dataIndex: 'organizationName', render: (_, p) => <Space><a>{p.organizationName}</a>{p.verified && <Tag color="success">Vérifiée</Tag>}</Space> },
          { title: 'Accroche', dataIndex: 'headline', ellipsis: true },
          { title: 'Rubriques', dataIndex: 'rubrics', width: 140, render: (_, p) => p.rubrics.map((r) => RUBRIC[r]).join(', ') },
          { title: 'Soumise le', dataIndex: 'submittedAt', width: 160, render: (_, p) => fmtDateTime(p.submittedAt) },
        ]}
      />
      <Drawer open={!!open} onClose={() => setOpen(null)} size={600} title={open?.organizationName} destroyOnHidden>
        {open && <ProfileModeration key={open.id} p={open} onDone={() => { setOpen(null); ref.current?.reload(); }} />}
      </Drawer>
    </>
  );
}

/** Recherche des professionnels publiés (vue « candidats » de l'équipe commerciale). */
function Candidates() {
  const [rubric, setRubric] = useState<Rubric | undefined>();
  return (
    <ProTable<Candidate>
      rowKey="id"
      options={{ reload: true, density: false, setting: false }}
      search={{ labelWidth: 'auto', searchText: 'Rechercher', resetText: 'Réinitialiser' }}
      params={{ rubric }}
      headerTitle="Professionnels publiés"
      toolBarRender={() => [<Select key="r" allowClear aria-label="Rubrique" placeholder="Les deux rubriques" style={{ width: 150 }} value={rubric} onChange={setRubric} options={Object.entries(RUBRIC).map(([value, label]) => ({ value, label }))} />]}
      request={async (params) => {
        const r = await api<{ items: Candidate[]; total: number }>('/api/admin/designbuild/candidates', { query: { rubric, q: params.q, city: params.city, verified: params.verified ? 'true' : undefined, page: params.current ?? 1, perPage: 24 } });
        return { data: r.items, success: true, total: r.total };
      }}
      pagination={{ pageSize: 24, showSizeChanger: false }}
      columns={[
        { title: 'Recherche', dataIndex: 'q', hideInTable: true },
        { title: 'Ville', dataIndex: 'city', hideInTable: true },
        { title: 'Vérifiés seulement', dataIndex: 'verified', hideInTable: true, valueType: 'switch' },
        { title: 'Professionnel', dataIndex: 'name', search: false, render: (_, c) => <Space><a href={`${env.NEXT_PUBLIC_SITE_URL}/${rubric ?? 'design'}/pro/${c.slug}`} target="_blank" rel="noreferrer">{c.name}</a>{c.verified && <Tag color="success">Vérifié</Tag>}<ExampleTag row={c} /></Space> },
        { title: 'Accroche', dataIndex: 'headline', search: false, ellipsis: true },
        { title: 'Villes', dataIndex: 'cities', search: false, render: (_, c) => c.cities.slice(0, 4).join(', ') },
      ]}
    />
  );
}

type InspForm = { rubric: Rubric; title: string; description?: string; tags?: string[]; position?: number; status?: 'draft' | 'published' };

function InspirationForm({ initial, trigger, onDone }: { initial?: Inspiration; trigger: React.ReactElement; onDone: () => void }) {
  const save = useAction(
    async (v: InspForm) => {
      if (initial && v.status === 'published' && initial.status !== 'published') {
        refuseUnseen(initial, stillThere((await api<{ items: Inspiration[] }>('/api/admin/designbuild/inspirations')).items, initial.id), { rubric: 'Rubrique', title: 'Titre', description: 'Description', tags: 'Tags', image: 'Photo', profileId: 'Professionnel' });
      }
      const body = { rubric: v.rubric, title: v.title, description: v.description ?? '', tags: v.tags ?? [], position: v.position ?? 0 };
      return initial ? api(`/api/admin/designbuild/inspirations/${initial.id}`, { method: 'PATCH', body: { ...body, status: v.status ?? initial.status } }) : api('/api/admin/designbuild/inspirations', { body });
    },
    { success: 'Inspiration enregistrée', onSuccess: onDone },
  );
  return (
    <ModalForm<InspForm>
      title={initial ? `Modifier « ${initial.title} »` : 'Nouvelle inspiration'}
      trigger={trigger}
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      modalProps={{ destroyOnHidden: true }}
      initialValues={initial ?? { rubric: 'design', position: 0, tags: [] }}
      onFinish={async (v) => {
        await save.mutateAsync(v);
        return true;
      }}
    >
      <ProFormSelect name="rubric" label="Rubrique" options={Object.entries(RUBRIC).map(([value, label]) => ({ value, label }))} rules={[{ required: true }]} />
      <ProFormText name="title" label="Titre" rules={[{ required: true, min: 3, max: 160 }]} />
      <ProFormTextArea name="description" label="Description" fieldProps={{ maxLength: 3000, showCount: true, rows: 4 }} />
      <Form.Item name="tags" label="Tags" tooltip="Espaces du cabinet, thèmes, spécialités : vocabulaire commun (Contenus > Tags) ; un nouveau libellé est créé à l’enregistrement." rules={[{ type: 'array', max: 10 }]}>
        <TagSelect target="inspiration" allowCreate />
      </Form.Item>
      <ProFormDigit name="position" label="Ordre" min={0} max={10000} />
      {initial && <ProFormSelect name="status" allowClear={false} label="Statut" options={[{ value: 'draft', label: 'Brouillon' }, { value: 'published', label: 'Publiée' }]} tooltip="Une inspiration publiée doit avoir une photo." />}
    </ModalForm>
  );
}

function Inspirations() {
  const { modal } = App.useApp();
  const ref = useRef<ActionType>(null);
  const reload = () => ref.current?.reload();
  const del = useAction((id: string) => api(`/api/admin/designbuild/inspirations/${id}`, { method: 'DELETE' }), { success: 'Inspiration supprimée', onSuccess: reload });
  const upload = useAction(
    (v: { id: string; file: File }) => {
      const form = new FormData();
      form.append('image', v.file);
      return api(`/api/admin/designbuild/inspirations/${v.id}/image`, { form });
    },
    { success: 'Photo enregistrée', onSuccess: reload },
  );
  return (
    <ProTable<Inspiration>
      actionRef={ref}
      rowKey="id"
      search={false}
      options={{ reload: true, density: false, setting: false }}
      headerTitle="Galerie d’inspirations (cabinets réalisés)"
      toolBarRender={() => [<InspirationForm key="n" trigger={<Button type="primary">Nouvelle inspiration</Button>} onDone={reload} />]}
      request={async () => ({ data: (await api<{ items: Inspiration[] }>('/api/admin/designbuild/inspirations')).items, success: true })}
      pagination={{ pageSize: 20, showSizeChanger: false }}
      columns={[
        { title: 'Photo', dataIndex: 'image', width: 110, render: (_, i) => (i.image ? <Image src={i.image.small} alt={i.title} width={88} height={60} style={{ objectFit: 'cover', borderRadius: 6 }} preview={{ src: i.image.large }} /> : <Tag color="warning">Sans photo</Tag>) },
        { title: 'Titre', dataIndex: 'title', ellipsis: true, render: (_, i) => <>{i.title}<ExampleTag row={i} /></> },
        { title: 'Rubrique', dataIndex: 'rubric', width: 100, render: (_, i) => RUBRIC[i.rubric] },
        { title: 'Étiquettes', dataIndex: 'tags', render: (_, i) => i.tags.map((t) => <Tag key={t}>{t}</Tag>) },
        { title: 'Ordre', dataIndex: 'position', width: 70 },
        { title: 'Statut', dataIndex: 'status', width: 110, render: (_, i) => (i.status === 'published' ? <Tag color="success">Publiée</Tag> : <Tag>Brouillon</Tag>) },
        {
          title: '',
          valueType: 'option',
          width: 230,
          render: (_, i) => [
            <InspirationForm key="e" initial={i} trigger={<a>Modifier</a>} onDone={reload} />,
            <Upload key="u" accept="image/jpeg,image/png,image/webp" showUploadList={false} beforeUpload={(f) => { upload.mutate({ id: i.id, file: f }); return false; }}>
              <a>{i.image ? 'Changer la photo' : 'Ajouter la photo'}</a>
            </Upload>,
            <a key="d" onClick={() => modal.confirm({ title: `Supprimer « ${i.title} » ?`, okText: 'Supprimer', cancelText: 'Annuler', okButtonProps: { danger: true }, onOk: () => del.mutateAsync(i.id) })}>
              Supprimer
            </a>,
          ],
        },
      ]}
    />
  );
}

/** Design + Build : demandes de projet et transmission aux professionnels, modération des fiches, inspirations. */
export default function DesignBuildAdmin() {
  const can = useCan();
  return (
    <PageContainer title="Aménagement et travaux">
      <Tabs
        destroyOnHidden
        items={allowedTabs([
          { key: 'projets', droits: ['can_manage_leads'], label: 'Demandes de projet', children: <Projects /> },
          { key: 'fiches', droits: ['can_moderate'], label: 'Fiches à modérer', children: <Profiles /> },
          { key: 'gestion', droits: ['can_manage_content'], label: 'Fiches (gérer)', children: <ContentPros /> },
          { key: 'pros', droits: ['can_manage_leads'], label: 'Professionnels', children: <Candidates /> },
          { key: 'inspirations', droits: ['can_edit_content'], label: 'Inspirations', children: <Inspirations /> },
        ], can)}
      />
    </PageContainer>
  );
}
