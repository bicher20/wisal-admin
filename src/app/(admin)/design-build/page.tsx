'use client';

import { TagSelect } from '@/components/tags/tag-select';
import { ProFormDigit, ProFormSelect, ProFormText, ProFormTextArea, type ActionType } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Descriptions, Drawer, Form, Image, Input, Segmented, Space, Tabs, Tag, Typography, Upload } from 'antd';
import { Select } from '@/components/select';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { PROJECT_STATUS, RUBRIC, type Project, type Rubric } from '@/components/crm/project';
import { ImageOrigin, type Origin } from '@/components/image-origin';
import { useDisplay } from '@/lib/display';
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

const PROFILE_STATUS: Record<string, { label: string; color: string }> = {
  pending: { label: 'À modérer', color: 'gold' },
  published: { label: 'Publiée', color: 'success' },
  rejected: { label: 'À corriger', color: 'error' },
  suspended: { label: 'Suspendue', color: 'default' },
  draft: { label: 'Brouillon', color: 'default' },
};

type Candidate = { id: string; slug: string; name: string; verified: boolean; headline: string; cities: string[]; services: string[] };
type Profile = { id: string; slug: string; organizationName: string; verified: boolean; rubrics: Rubric[]; headline: string; description: string; cities: string[]; services: string[]; status: string; rejectionReason: string | null; submittedAt: string | null; website: string | null; yearsExperience: number | null; dentalProjectsCount: number | null; priceMinMad?: number | null; priceMaxMad?: number | null; priceUnit?: string | null; photos?: ReviewPhoto[]; updatedAt?: string };
type Inspiration = { id: string; slug: string; rubric: Rubric; title: string; description: string; tags: string[]; profileId: string | null; image: { large: string; small: string } | null; origine?: Origin; status: 'draft' | 'published'; position: number };

// Libellés repris de l'API (designbuild.schema.ts)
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

/** Demandes d'aménagement et de travaux : une ligne ouvre la fiche du CRM, où se fait tout le traitement. */
function Projects() {
  const show = useDisplay();
  const ref = useRef<ActionType>(null);
  const [rubric, setRubric] = useState<Rubric | undefined>();
  const [status, setStatus] = useState<string | undefined>();
  const router = useRouter();
  return (
    <ProTable<Project>
      actionRef={ref}
      rowKey="id"
      search={false}
      options={{ reload: true, density: false, setting: false }}
      params={{ rubric, status }}
      headerTitle="Demandes de projet"
      toolBarRender={() => [
        <Select key="r" allowClear aria-label="Rubrique" placeholder="Les deux rubriques" style={{ width: 150 }} value={rubric} onChange={setRubric} options={Object.entries(RUBRIC).map(([value, label]) => ({ value, label }))} />,
        <Select key="s" allowClear aria-label="Statut" placeholder="Tous les statuts" style={{ width: 170 }} value={status} onChange={setStatus} options={Object.keys(PROJECT_STATUS).map((value) => ({ value, label: show.projectStatus(value) }))} />,
      ]}
      request={async (params) => {
        const r = await api<{ items: Project[]; total: number }>('/api/admin/designbuild/projects', { query: { rubric, status, page: params.current ?? 1, perPage: params.pageSize ?? 20 } });
        return { data: r.items, success: true, total: r.total };
      }}
      pagination={{ pageSize: 20, showSizeChanger: false }}
      onRow={(p) => ({ onClick: () => router.push(`/crm/${p.leadId}`), style: { cursor: 'pointer' } })}
      columns={[
        { title: 'Référence', dataIndex: 'reference', width: 140, render: (_, p) => <Link href={`/crm/${p.leadId}`} onClick={(e) => e.stopPropagation()}>{p.reference}</Link> },
        { title: 'Rubrique', dataIndex: 'rubric', width: 100, render: (_, p) => RUBRIC[p.rubric] },
        { title: 'Ville', dataIndex: 'city', width: 140 },
        { title: 'Statut', dataIndex: 'status', width: 130, render: (_, p) => <Tag color={PROJECT_STATUS[p.status]?.color}>{show.projectStatus(p.status)}</Tag> },
        { title: 'Reçue le', dataIndex: 'createdAt', width: 160, render: (_, p) => fmtDateTime(p.createdAt) },
      ]}
    />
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
        <ReviewPhotos photos={p.photos} of="du professionnel" origin={{ type: 'pro_profile', onChange: () => void readProfile(p).then((now) => now && setShown(now), (err: unknown) => void message.error(explain(err))) }} fresh={new Set(p.photos.filter((ph) => !seen.has(ph.id)).map((ph) => ph.id))} />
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
        { title: 'Photo', dataIndex: 'image', width: 140, render: (_, i) => (i.image ? <><Image src={i.image.small} alt={i.title} width={88} height={60} style={{ objectFit: 'cover', borderRadius: 6 }} preview={{ src: i.image.large }} /><ImageOrigin type="inspiration" image={i} label={i.title} onChange={reload} /></> : <Tag color="warning">Sans photo</Tag>) },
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
