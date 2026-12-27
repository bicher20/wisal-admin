'use client';

import { ProForm, ProFormDigit, ProFormSelect, ProFormText, ProFormTextArea, type ActionType } from '@ant-design/pro-components';
import { ProTable } from '@/components/pro-table';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Col, Descriptions, Drawer, Form, Image, Input, Radio, Row, Segmented, Space, Tabs, Tag, Typography, Upload } from 'antd';
import { Select } from '@/components/select';
import { useRef, useState } from 'react';
import { useKeptForm, type OntoFresh } from '@/components/kept-form';
import { changedFields, NOTHING } from '@/lib/changes';
import { ImageOrigin, isRealPhoto, ORIGIN_HELP, type Origin } from '@/components/image-origin';
import { api, explain } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { saved, useAction } from '@/lib/hooks';
import { env } from '@/lib/env';
import { ExportButton, History, OwnerSelect, trashDuration, TrashTag, useBulk, useTrashConfirm, rowsSeen, useSeenBeforePublish, useTrashDays } from './shared';
import { KeepDraft } from '@/components/keep-draft';
import { removeDraft } from '@/lib/form-drafts';

type Meta = { designServices: Record<string, string>; buildTrades: Record<string, string>; priceUnits: Record<string, string> };
type Pro = {
  id: string;
  slug: string;
  organizationId: string;
  organizationName: string;
  rubrics: ('design' | 'build')[];
  headline: string;
  description: string;
  services: string[];
  cities: string[];
  priceMinMad: number | null;
  priceMaxMad: number | null;
  priceUnit: string | null;
  yearsExperience: number | null;
  dentalProjectsCount: number | null;
  website: string | null;
  status: string;
  rejectionReason: string | null;
  verified: boolean;
  photos: number;
  forwards: number;
  trashId: string | null;
  publishedAt: string | null;
  updatedAt: string;
};
type ProDetail = Pro & {
  members: { userId: string; name: string; email: string; role: string }[];
  photoItems: { id: string; caption: string | null; small: string; large: string; origine?: Origin }[];
  trash: { id: string; deletedAt: string; purgeAfter: string; previousStatus: string; reason: string | null } | null;
};

export const PRO_STATUS: Record<string, { label: string; color: string }> = {
  draft: { label: 'Brouillon', color: 'default' },
  pending: { label: 'À modérer', color: 'gold' },
  published: { label: 'Publiée', color: 'success' },
  rejected: { label: 'À corriger', color: 'error' },
  suspended: { label: 'Suspendue', color: 'default' },
};
const RUBRIC: Record<string, string> = { design: 'Aménagement', build: 'Travaux' };
const opts = (m?: Record<string, string>) => Object.entries(m ?? {}).map(([value, label]) => ({ value, label }));
const useMeta = () => useQuery({ queryKey: ['pros-meta'], staleTime: 3600_000, queryFn: () => api<Meta>('/api/pros/meta') });

/** Champs de la fiche (création et modification) : services proposés selon les rubriques cochées. */
function ProFields() {
  const meta = useMeta().data;
  return (
    <>
      <ProFormSelect name="rubrics" label="Rubriques" mode="multiple" options={opts(RUBRIC)} rules={[{ required: true, message: 'Au moins une rubrique.' }]} />
      <ProFormText name="headline" label="Accroche" rules={[{ required: true, min: 10, max: 160, message: 'Entre 10 et 160 caractères.' }]} fieldProps={{ showCount: true, maxLength: 160 }} />
      <ProFormTextArea name="description" label="Présentation" fieldProps={{ rows: 5, showCount: true, maxLength: 5000 }} />
      <ProForm.Item noStyle shouldUpdate>
        {(form) => {
          const r = (form.getFieldValue('rubrics') as string[] | undefined) ?? [];
          const options = [
            ...(r.includes('design') ? [{ label: 'Aménagement', options: opts(meta?.designServices) }] : []),
            ...(r.includes('build') ? [{ label: 'Travaux', options: opts(meta?.buildTrades) }] : []),
          ];
          return <ProFormSelect name="services" label="Services et corps de métier" mode="multiple" options={options} tooltip="Listes gérées dans Contenus › Catégories." />;
        }}
      </ProForm.Item>
      <ProFormSelect name="cities" label="Villes desservies" mode="tags" rules={[{ required: true, message: 'Au moins une ville.' }]} fieldProps={{ open: false, tokenSeparators: [','] }} />
      <Row gutter={12}>
        <Col xs={24} md={8}>
          <ProFormDigit name="priceMinMad" label="Prix min (MAD)" min={0} fieldProps={{ precision: 0, style: { width: '100%' } }} />
        </Col>
        <Col xs={24} md={8}>
          <ProFormDigit name="priceMaxMad" label="Prix max (MAD)" min={0} fieldProps={{ precision: 0, style: { width: '100%' } }} />
        </Col>
        <Col xs={24} md={8}>
          <ProFormSelect name="priceUnit" label="Unité" options={opts(meta?.priceUnits)} allowClear />
        </Col>
        <Col xs={24} md={8}>
          <ProFormDigit name="yearsExperience" label="Années d’expérience" min={0} max={80} fieldProps={{ precision: 0, style: { width: '100%' } }} />
        </Col>
        <Col xs={24} md={8}>
          <ProFormDigit name="dentalProjectsCount" label="Projets dentaires" min={0} fieldProps={{ precision: 0, style: { width: '100%' } }} />
        </Col>
      </Row>
      <ProFormText name="website" label="Site web" rules={[{ type: 'url', message: 'Adresse http(s) attendue.' }]} />
    </>
  );
}

/** Valeurs vides : absentes en création, null en modification (effacement du champ). */
function toData(v: Record<string, unknown>, forUpdate: boolean) {
  const out: Record<string, unknown> = {};
  for (const k of ['rubrics', 'headline', 'description', 'services', 'cities', 'priceMinMad', 'priceMaxMad', 'priceUnit', 'yearsExperience', 'dentalProjectsCount', 'website']) {
    const x = v[k];
    if (x === undefined || x === null || x === '') {
      if (forUpdate && !['rubrics', 'headline', 'cities', 'services', 'description'].includes(k)) out[k] = null;
      else if (k === 'description') out[k] = '';
    } else out[k] = typeof x === 'string' ? x.trim() : x;
  }
  return out;
}

function ProCreate({ onCreated }: { onCreated: (id: string) => void }) {
  const create = useAction((body: Record<string, unknown>) => api<{ id: string }>('/api/admin/content/pros', { body }), { success: 'Fiche créée en brouillon : ajoutez des photos puis publiez-la.', onSuccess: (r) => { removeDraft('creation'); onCreated(r.id); } });
  const [mode, setMode] = useState<'new' | 'existing'>('new');
  const [q, setQ] = useState('');
  const orgs = useQuery({ queryKey: ['pro-orgs', q], enabled: mode === 'existing', queryFn: () => api<{ items: { id: string; name: string; type: string; city: string | null }[] }>('/api/admin/content/organizations', { query: { q: q || undefined, limit: 50 } }) });
  return (
    <ProForm
      initialValues={{ rubrics: ['design'], description: '' }}
      submitter={{ searchConfig: { submitText: 'Créer en brouillon' }, resetButtonProps: false }}
      onFinish={async (v: Record<string, unknown>) => {
        const body = mode === 'new' ? { ownerId: v.ownerId, organizationName: v.organizationName, data: toData(v, false) } : { organizationId: v.organizationId, data: toData(v, false) };
        return saved(create.mutateAsync(body));
      }}
    >
      <KeepDraft id="creation" label="Nouvelle fiche professionnelle" />
      <Radio.Group value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} style={{ marginBottom: 16 }} optionType="button" options={[{ value: 'new', label: 'Nouvelle structure pour un compte' }, { value: 'existing', label: 'Structure existante' }]} />
      {mode === 'new' ? (
        <>
          <ProForm.Item name="ownerId" label="Compte du professionnel" rules={[{ required: true, message: 'Choisissez le compte.' }]} tooltip="Il devient propriétaire de la structure et retrouve la fiche dans son espace.">
            <OwnerSelect />
          </ProForm.Item>
          <ProFormText name="organizationName" label="Nom de la structure" rules={[{ required: true, min: 2, max: 160 }]} />
        </>
      ) : (
        <ProForm.Item name="organizationId" label="Structure (cabinet de conception ou entreprise de travaux)" rules={[{ required: true, message: 'Choisissez la structure.' }]}>
          <Select
            showSearch={{ filterOption: false, onSearch: setQ }}
            placeholder="Nom de la structure"
            options={(orgs.data?.items ?? []).filter((o) => ['design_firm', 'contractor'].includes(o.type)).map((o) => ({ value: o.id, label: `${o.name}${o.city ? ` · ${o.city}` : ''}` }))}
          />
        </ProForm.Item>
      )}
      <ProFields />
    </ProForm>
  );
}

function Portfolio({ p, onChange }: { p: ProDetail; onChange: () => void }) {
  const { modal } = App.useApp();
  const [caption, setCaption] = useState('');
  const upload = useAction(
    (file: File) => {
      const fd = new FormData();
      fd.append('photos', file);
      if (caption.trim()) fd.append('captions', caption.trim());
      return api(`/api/admin/content/pros/${p.id}/photos`, { form: fd });
    },
    {
      success: 'Photo ajoutée',
      onSuccess: () => {
        setCaption('');
        onChange();
      },
    },
  );
  const del = useAction((photoId: string) => api(`/api/admin/content/pros/${p.id}/photos/${photoId}`, { method: 'DELETE' }), { success: 'Photo supprimée', onSuccess: onChange });
  const order = useAction((ids: string[]) => api(`/api/admin/content/pros/${p.id}/photos/order`, { body: { ids } }), { success: 'Ordre enregistré', onSuccess: onChange });
  const move = (i: number, d: -1 | 1) => {
    const ids = p.photoItems.map((x) => x.id);
    [ids[i], ids[i + d]] = [ids[i + d]!, ids[i]!];
    order.mutate(ids);
  };
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      <Typography.Text type="secondary">20 photos de réalisations au plus ; JPEG, PNG ou WebP (SVG refusé), réencodées par Wisal. La première sert de couverture dans l’annuaire. {ORIGIN_HELP}</Typography.Text>
      <Space.Compact block>
        <Input placeholder="Légende de la prochaine photo (facultatif)" value={caption} maxLength={160} onChange={(e) => setCaption(e.target.value)} />
        <Upload
          accept="image/jpeg,image/png,image/webp"
          showUploadList={false}
          customRequest={({ file, onSuccess, onError }) => void upload.mutateAsync(file as File).then(() => onSuccess?.({}), (e: Error) => onError?.(e))}
        >
          <Button loading={upload.isPending} data-testid="pro-photo-upload">
            Ajouter une photo
          </Button>
        </Upload>
      </Space.Compact>
      <Row gutter={[8, 8]}>
        {p.photoItems.map((ph, i) => (
          <Col key={ph.id} xs={12} md={8}>
            <Space orientation="vertical" size={4} style={{ width: '100%' }}>
              <Image src={ph.small} alt={ph.caption ?? `Réalisation ${i + 1}`} style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 8 }} preview={{ src: ph.large }} />
              {ph.caption && <Typography.Text type="secondary">{ph.caption}</Typography.Text>}
              <Space size={4} wrap>
                {ph.id === p.photoItems.find(isRealPhoto)?.id && <Tag color="blue">Couverture</Tag>}
                <Button size="small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Avancer">
                  ←
                </Button>
                <Button size="small" disabled={i === p.photoItems.length - 1} onClick={() => move(i, 1)} aria-label="Reculer">
                  →
                </Button>
                <Button size="small" danger onClick={() => modal.confirm({ title: 'Supprimer cette photo ?', content: 'Le fichier est supprimé définitivement.', okText: 'Supprimer', cancelText: 'Annuler', okButtonProps: { danger: true }, onOk: () => del.mutateAsync(ph.id) })}>
                  Supprimer
                </Button>
              </Space>
              <ImageOrigin type="pro_profile" image={ph} label={`réalisation ${i + 1}`} onChange={onChange} />
            </Space>
          </Col>
        ))}
      </Row>
    </Space>
  );
}

function Publication({ p, onChange }: { p: ProDetail; onChange: () => void }) {
  const { modal } = App.useApp();
  const trashConfirm = useTrashConfirm();
  const trashDays = useTrashDays();
  const [reason, setReason] = useState('');
  const seen = useSeenBeforePublish(['content-pro', p.id], p, `/api/admin/content/pros/${p.id}`);
  const act = useAction(async (v: { action: string; reason?: string }) => {
    if (v.action === 'publish') await seen();
    return api(`/api/admin/content/pros/${p.id}/status`, { body: v });
  }, { success: (r) => `Statut : ${PRO_STATUS[(r as { status: string }).status]?.label ?? ''}`, onSuccess: onChange });
  const trash = useAction((r?: string) => api(`/api/admin/content/pros/${p.id}`, { method: 'DELETE', body: r ? { reason: r } : {} }), { success: 'Fiche mise à la corbeille', onSuccess: onChange });
  const restore = useAction(() => api(`/api/admin/content/pros/${p.id}/restore`, { body: {} }), { success: 'Fiche restaurée', onSuccess: onChange });
  const publicUrl = `${env.NEXT_PUBLIC_SITE_URL}/${p.rubrics[0]}/pro/${p.slug}`;
  if (p.trash)
    return (
      <Space orientation="vertical" style={{ width: '100%' }}>
        <Alert type="warning" showIcon title={`Dans la corbeille depuis le ${fmtDateTime(p.trash.deletedAt)}`} description={`Suppression définitive automatique le ${fmtDate(p.trash.purgeAfter)}.${p.trash.reason ? ` Motif : ${p.trash.reason}` : ''}`} />
        <Button type="primary" loading={restore.isPending} onClick={() => restore.mutate()} data-testid="restore">
          Restaurer
        </Button>
      </Space>
    );
  return (
    <Space orientation="vertical" style={{ width: '100%' }} size="middle">
      <Descriptions
        size="small"
        column={1}
        bordered
        items={[
          { key: 's', label: 'Statut', children: <Tag color={PRO_STATUS[p.status]?.color}>{PRO_STATUS[p.status]?.label ?? p.status}</Tag> },
          { key: 'v', label: 'Structure', children: <Space>{p.organizationName}{p.verified ? <Tag color="success">Vérifiée</Tag> : <Tag color="warning">Non vérifiée</Tag>}</Space> },
          { key: 'p', label: 'Publiée le', children: fmtDateTime(p.publishedAt) },
          { key: 'f', label: 'Demandes transmises', children: p.forwards },
          ...(p.rejectionReason ? [{ key: 'r', label: 'Dernier motif', children: p.rejectionReason }] : []),
        ]}
      />
      {p.status === 'published' && (
        <a href={publicUrl} target="_blank" rel="noreferrer" data-testid="public-link">
          Voir sur le site
        </a>
      )}
      <Space wrap>
        {p.status !== 'published' && (
          <Button type="primary" loading={act.isPending} onClick={() => act.mutate({ action: 'publish' })} data-testid="publish">
            Publier
          </Button>
        )}
        {['published', 'pending'].includes(p.status) && (
          <Button loading={act.isPending} onClick={() => modal.confirm({ title: 'Retirer cette fiche de l’annuaire ?', content: 'Elle repasse en brouillon ; le professionnel est prévenu.', okText: 'Retirer', cancelText: 'Annuler', onOk: () => act.mutateAsync({ action: 'unpublish' }) })} data-testid="unpublish">
            Retirer de l’annuaire
          </Button>
        )}
        <Button danger loading={trash.isPending} onClick={() => trashConfirm(p.organizationName, p.forwards ? `Conservée pendant ${trashDuration(trashDays)} : ${p.forwards} demande(s) transmise(s) (jamais effacées).` : null, (r) => trash.mutateAsync(r))} data-testid="trash">
          Mettre à la corbeille
        </Button>
      </Space>
      <Space.Compact style={{ width: '100%' }}>
        <Input placeholder="Motif (correction demandée ou suspension, envoyé au professionnel)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
        <Button disabled={reason.trim().length < 3} loading={act.isPending} onClick={() => act.mutate({ action: 'request_changes', reason: reason.trim() })}>
          Demander une correction
        </Button>
        <Button danger disabled={reason.trim().length < 3} loading={act.isPending} onClick={() => act.mutate({ action: 'suspend', reason: reason.trim() })}>
          Suspendre
        </Button>
      </Space.Compact>
    </Space>
  );
}

const proInitial = (p: ProDetail) => ({ ...p, priceMinMad: p.priceMinMad ?? undefined, priceMaxMad: p.priceMaxMad ?? undefined, priceUnit: p.priceUnit ?? undefined, yearsExperience: p.yearsExperience ?? undefined, dentalProjectsCount: p.dentalProjectsCount ?? undefined, website: p.website ?? undefined });

export function ProEditor({ id, onChanged }: { id: string; onChanged: () => void }) {
  const qc = useQueryClient();
  const res = useQuery({ queryKey: ['content-pro', id], queryFn: () => api<ProDetail>(`/api/admin/content/pros/${id}`) });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['content-pro', id] });
    void qc.invalidateQueries({ queryKey: ['content-history', 'pro_profile', id] });
    onChanged();
  };
  const edit = useAction(
    async (onto: OntoFresh) => {
      const now = await api<ProDetail>(`/api/admin/content/pros/${id}`);
      const before = proInitial(now);
      const after = onto(before, () => qc.setQueryData(['content-pro', id], now));
      if (!after) return null;
      const all = toData(after, true);
      const data = changedFields<Record<string, unknown>>(toData(before, true), all);
      // Prix et unité se contrôlent ensemble
      const price = ['priceMinMad', 'priceMaxMad', 'priceUnit'];
      if (price.some((k) => k in data)) for (const k of price) data[k] = all[k];
      return Object.keys(data).length ? api(`/api/admin/content/pros/${id}`, { method: 'PATCH', body: { data } }) : null;
    },
    { success: (r) => (r === null ? NOTHING : 'Fiche enregistrée'), onSuccess: refresh },
  );
  const meta = useMeta().data;
  const [form] = Form.useForm();
  const kept = useKeptForm(form, id, res.data && proInitial(res.data));
  if (res.isPending) return <Typography.Text>Chargement…</Typography.Text>;
  // Relecture en échec après un premier chargement : la fiche et la saisie restent
  if (res.isError && !res.data) return <Alert type="error" title={explain(res.error)} />;
  const p = res.data;
  return (
    <Tabs
      items={[
        {
          key: 'fiche',
          label: 'Fiche',
          children: (
            <>
              <Typography.Paragraph type="secondary">
                {p.organizationName} · {p.members.map((m) => `${m.name} (${m.email})`).join(', ') || 'aucun membre'} {p.trash && <TrashTag purgeAfter={p.trash.purgeAfter} />}
              </Typography.Paragraph>
              {kept.notice({ rubrics: RUBRIC, services: { ...meta?.designServices, ...meta?.buildTrades }, priceUnit: meta?.priceUnits })}
              <ProForm
                form={form}
                initialValues={proInitial(p)}
                submitter={{ searchConfig: { submitText: 'Enregistrer' }, resetButtonProps: false }}
                onFinish={() => kept.save(edit.mutateAsync(kept.edit()))}
              >
                <ProFields />
              </ProForm>
            </>
          ),
        },
        { key: 'photos', label: `Photos (${p.photoItems.length})`, children: <Portfolio p={p} onChange={refresh} /> },
        { key: 'publication', label: 'Publication', children: <Publication p={p} onChange={refresh} /> },
        { key: 'historique', label: 'Historique', children: <History targetType="pro_profile" targetId={p.id} /> },
      ]}
    />
  );
}

type BulkAction = 'publish' | 'unpublish' | 'trash' | 'restore';
const BULK_LABEL: Record<BulkAction, string> = { publish: 'Publier', unpublish: 'Retirer de l’annuaire', trash: 'Mettre à la corbeille', restore: 'Restaurer' };

/** Fiches Aménagement / Travaux gérées par l'équipe : liste, création au nom d'une structure, fiche, portfolio, publication, corbeille. */
export function ContentPros() {
  const ref = useRef<ActionType>(null);
  const bulk = useBulk();
  const [view, setView] = useState<'exclude' | 'only'>('exclude');
  const [status, setStatus] = useState<string | undefined>();
  const [rubric, setRubric] = useState<string | undefined>();
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  /** Lignes cochées, telles qu'affichées : relues avant de publier. */
  const [rows, setRows] = useState<Pro[]>([]);
  const [open, setOpen] = useState<string | 'new' | null>(null);
  const filters = { status, rubric, q: q || undefined, trash: view };
  const reload = () => ref.current?.reload();
  return (
    <>
      {selected.length > 0 && (
        <Space wrap style={{ marginBottom: 12 }} data-testid="bulk-bar">
          <Typography.Text strong>{selected.length} sélectionnée(s)</Typography.Text>
          {(view === 'only' ? (['restore'] as const) : (['publish', 'unpublish', 'trash'] as const)).map((a) => (
            <Button key={a} size="small" danger={a === 'trash'} onClick={() => bulk({ title: `${BULK_LABEL[a]} ${selected.length} fiche(s) ?`, okText: BULK_LABEL[a], danger: a === 'trash', check: a === 'publish' ? () => rowsSeen(rows, '/api/admin/content/pros') : undefined, path: '/api/admin/content/pros/bulk', body: () => ({ ids: selected, action: a }), onDone: () => { setSelected([]); reload(); } })} data-testid={`bulk-${a}`}>
              {BULK_LABEL[a]}
            </Button>
          ))}
          <Button size="small" type="link" onClick={() => setSelected([])}>
            Désélectionner
          </Button>
        </Space>
      )}
      <ProTable<Pro>
        actionRef={ref}
        rowKey="id"
        search={false}
        headerTitle="Fiches des professionnels"
        options={{ reload: true, density: false, setting: false }}
        params={filters}
        rowSelection={{ selectedRowKeys: selected, onChange: (k, r) => { setSelected(k as string[]); setRows(r.filter(Boolean)); } }}
        tableAlertRender={false}
        toolBarRender={() => [
          <Segmented key="v" value={view} onChange={(v) => { setView(v as typeof view); setSelected([]); }} options={[{ value: 'exclude', label: 'Fiches' }, { value: 'only', label: 'Corbeille' }]} />,
          <ExportButton key="csv" path="/api/admin/content/pros/export.csv" filters={filters} name="fiches-pros" />,
          <Button key="new" type="primary" onClick={() => setOpen('new')} data-testid="new-pro">
            Nouvelle fiche
          </Button>,
        ]}
        toolbar={{
          filter: (
            <Space wrap>
              <Input.Search allowClear placeholder="Structure, accroche" style={{ width: 240 }} onSearch={(v) => setQ(v.trim())} data-testid="pro-search" />
              <Select allowClear placeholder="Statut" style={{ width: 150 }} value={status} onChange={setStatus} options={Object.entries(PRO_STATUS).map(([value, s]) => ({ value, label: s.label }))} />
              <Select allowClear placeholder="Rubrique" style={{ width: 150 }} value={rubric} onChange={setRubric} options={opts(RUBRIC)} />
            </Space>
          ),
        }}
        request={async (params) => {
          const pageSize = params.pageSize ?? 20;
          const r = await api<{ items: Pro[]; total: number }>('/api/admin/content/pros', { query: { ...filters, limit: pageSize, offset: ((params.current ?? 1) - 1) * pageSize } });
          return { data: r.items, total: r.total, success: true };
        }}
        pagination={{ defaultPageSize: 20, showSizeChanger: true, showTotal: (t) => `${t} fiche(s)` }}
        onRow={(p) => ({ onClick: () => setOpen(p.id), style: { cursor: 'pointer' } })}
        columns={[
          { title: 'Structure', dataIndex: 'organizationName', render: (_, p) => <a>{p.organizationName}</a> },
          { title: 'Rubriques', dataIndex: 'rubrics', width: 170, render: (_, p) => p.rubrics.map((r) => RUBRIC[r]).join(', ') },
          { title: 'Villes', dataIndex: 'cities', ellipsis: true, render: (_, p) => p.cities.join(', ') },
          { title: 'Photos', dataIndex: 'photos', width: 80 },
          { title: 'Statut', dataIndex: 'status', width: 130, render: (_, p) => (p.trashId ? <Tag color="error">Corbeille</Tag> : <Tag color={PRO_STATUS[p.status]?.color}>{PRO_STATUS[p.status]?.label ?? p.status}</Tag>) },
          { title: 'Mise à jour', dataIndex: 'updatedAt', width: 140, render: (_, p) => fmtDateTime(p.updatedAt) },
        ]}
      />
      <Drawer open={open !== null} onClose={() => setOpen(null)} size={760} title={open === 'new' ? 'Nouvelle fiche professionnelle' : 'Fiche professionnelle'} destroyOnHidden>
        {open === 'new' && (
          <ProCreate
            onCreated={(id) => {
              reload();
              setOpen(id);
            }}
          />
        )}
        {open && open !== 'new' && <ProEditor id={open} onChanged={reload} />}
      </Drawer>
    </>
  );
}
