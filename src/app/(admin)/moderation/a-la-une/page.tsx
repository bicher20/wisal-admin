'use client';

import { ProFormDigit, ProFormSelect, ProFormTextArea, type ActionType } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { Button, Popconfirm, Segmented, Space, Tag, Tooltip, Typography } from 'antd';
import { useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { apiWithVersion } from '@/lib/api-version';
import { differences, NOTHING, stillThere, useWholeEdit } from '@/lib/changes';
import { env } from '@/lib/env';
import { ProFormDateTimeRangePicker } from '@/components/date-time';
import { dayjs, fmtDateTime, fmtNumber } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { RUBRICS } from '@/lib/labels';
import { ModalForm } from '@/components/keep-draft';

type Promotion = {
  id: string;
  listingId: string;
  kind: 'sponsored' | 'editorial';
  priority: number;
  startsAt: string;
  endsAt: string;
  status: 'active' | 'paused' | 'ended';
  note: string | null;
  updatedAt?: string;
  listing: { id: string; title: string; slug: string; rubric: string; city: string; status: string; expiresAt: string | null; isExample?: boolean };
  eligible: boolean;
  live: boolean;
  impressions: number;
  clicks: number;
};
const KIND = { sponsored: { label: 'Sponsorisée', color: 'gold' }, editorial: { label: 'Sélection Wisal', color: 'blue' } } as const;
/** Annonces publiées (Immo et Transfer) correspondant à la recherche : seules celles-ci peuvent être mises à la une. */
async function searchListings(q?: string) {
  const query = { q: q?.trim() || undefined, perPage: 20, featured: 'false' };
  const res = await Promise.all(
    (['immo', 'transfer'] as const).map((rubric) =>
      api<{ items: { id: string; title: string; city: string }[] }>(`/api/${rubric}/listings`, { query })
        .then((r) => r.items.map((l) => ({ value: l.id, label: `${RUBRICS[rubric] ?? rubric} · ${l.title} — ${l.city}` })))
        .catch(() => []),
    ),
  );
  return res.flat();
}

type FormValues = { listingId: string; kind: 'sponsored' | 'editorial'; priority: number; period: [string, string]; note?: string };

const LABELS = { kind: 'Type', priority: 'Priorité', startsAt: 'Début', endsAt: 'Fin', note: 'Note interne' };
/** Secondes entières : le champ de date n'a pas les millisecondes, qui passeraient pour un changement. */
const iso = (d: string) => dayjs(d).millisecond(0).toISOString();
const fields = (p: Pick<Promotion, 'kind' | 'priority' | 'startsAt' | 'endsAt'> & { note?: string | null }) => ({ kind: p.kind, priority: p.priority, startsAt: iso(p.startsAt), endsAt: iso(p.endsAt), note: p.note?.trim() || null });
const reread = async (p: Promotion) => stillThere((await api<{ items: Promotion[] }>('/api/admin/promotions', { query: { listingId: p.listingId, limit: 100 } })).items, p.id);

function PromotionForm({ initial, trigger, onSaved }: { initial?: Promotion; trigger: React.ReactElement; onSaved: () => void }) {
  const edit = useWholeEdit(initial && fields(initial), LABELS, onSaved);
  const save = useAction(
    async (v: FormValues) => {
      const after = fields({ ...v, startsAt: v.period[0], endsAt: v.period[1] });
      if (!initial) return api('/api/admin/promotions', { body: { ...after, note: after.note ?? undefined, listingId: v.listingId.trim() } });
      let version: string | undefined;
      const diff = await edit.merge(after, async () => {
        const now = await reread(initial);
        version = now.updatedAt;
        return fields(now);
      });
      return diff && apiWithVersion(`/api/admin/promotions/${initial.id}`, { method: 'PATCH', body: diff.changes }, { updatedAt: version });
    },
    { success: (r) => (r === null ? NOTHING : 'Mise en avant enregistrée'), onSuccess: onSaved, onError: edit.onError },
  );
  return (
    <ModalForm<FormValues>
      title={initial ? `Mise en avant — ${initial.listing.title}` : 'Nouvelle mise en avant'}
      trigger={trigger}
      onOpenChange={edit.onOpenChange}
      modalProps={{ destroyOnHidden: true }}
      submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
      initialValues={initial ? { ...initial, note: initial.note ?? undefined, period: [initial.startsAt, initial.endsAt] } : { kind: 'editorial', priority: 5, period: [dayjs().toISOString(), dayjs().add(7, 'day').toISOString()] }}
      onFinish={async (v) => {
        await save.mutateAsync(v);
        return true;
      }}
    >
      {!initial && (
        <ProFormSelect
          name="listingId"
          label="Annonce"
          placeholder="Tapez quelques lettres du titre ou la ville"
          rules={[{ required: true, message: 'Choisissez une annonce publiée.' }]}
          showSearch
          debounceTime={300}
          fieldProps={{ filterOption: false, 'data-testid': 'promo-listing' } as Record<string, unknown>}
          request={async ({ keyWords }: { keyWords?: string }) => searchListings(keyWords)}
        />
      )}
      <ProFormSelect name="kind" label="Type" rules={[{ required: true }]} options={[{ value: 'sponsored', label: 'Sponsorisée (payée par l’annonceur, affichée « Sponsorisé »)' }, { value: 'editorial', label: 'Sélection Wisal (choix éditorial)' }]} />
      <ProFormDigit name="priority" label="Priorité (1 à 10, rotation équitable à priorité égale)" min={1} max={10} rules={[{ required: true, message: 'Indiquez une priorité.' }]} />
      <ProFormDateTimeRangePicker name="period" label="Période" rules={[{ required: true }]} />
      <ProFormTextArea name="note" label="Note interne" fieldProps={{ maxLength: 500 }} />
    </ModalForm>
  );
}

/**
 * Encart « À la une » au-dessus des résultats : 2 à 3 annonces qui respectent les filtres du visiteur,
 * séparées du classement normal. Les annonces expirées ou retirées sortent automatiquement.
 */
export default function Featured() {
  const ref = useRef<ActionType>(null);
  const [status, setStatus] = useState<'live' | 'active' | 'paused' | 'ended'>('live');
  const reload = () => ref.current?.reload();
  const patch = useAction((v: { id: string; status: 'paused' | 'ended' }) => api(`/api/admin/promotions/${v.id}`, { method: 'PATCH', body: { status: v.status } }), { success: 'Mise à jour', onSuccess: reload });
  /** Remise en diffusion : telle qu'affichée, pas telle qu'un collègue vient de la changer. */
  const resume = useAction(
    async (p: Promotion) => {
      const now = await reread(p);
      const names = differences({ ...fields(p), status: p.status }, { ...fields(now), status: now.status }, { ...LABELS, status: 'Statut' });
      if (names.length) {
        reload();
        throw new ApiError(409, 'CHANGED_SINCE', `Rien n’a été publié : ${names.map((n) => `« ${n} »`).join(', ')} ${names.length > 1 ? 'ont' : 'a'} changé depuis l’affichage. La liste est actualisée : relisez, puis recommencez.`);
      }
      return apiWithVersion(`/api/admin/promotions/${p.id}`, { method: 'PATCH', body: { status: 'active' } }, { updatedAt: now.updatedAt });
    },
    {
      success: 'Mise à jour',
      onSuccess: reload,
      onError: (e) => {
        if (e instanceof ApiError && e.code === 'PROMOTION_CHANGED') reload();
      },
    },
  );
  const del = useAction((id: string) => api(`/api/admin/promotions/${id}`, { method: 'DELETE' }), { success: 'Supprimée', onSuccess: reload });
  return (
    <PageContainer title="Annonces à la une" content={<Typography.Text type="secondary">Encart séparé des résultats : le tri choisi par le visiteur (prix, date) n’est jamais modifié.</Typography.Text>}>
      <ProTable<Promotion>
        actionRef={ref}
        rowKey="id"
        search={false}
        options={{ reload: true, density: false, setting: false }}
        params={{ status }}
        toolBarRender={() => [
          <Segmented key="s" value={status} onChange={(v) => setStatus(v as typeof status)} options={[{ value: 'live', label: 'En diffusion' }, { value: 'active', label: 'Actives' }, { value: 'paused', label: 'En pause' }, { value: 'ended', label: 'Terminées' }]} />,
          <PromotionForm key="n" trigger={<Button type="primary">Nouvelle mise en avant</Button>} onSaved={reload} />,
        ]}
        request={async (params) => {
          const pageSize = params.pageSize ?? 50;
          const offset = ((params.current ?? 1) - 1) * pageSize;
          const r = await api<{ items: Promotion[]; total: number }>('/api/admin/promotions', { query: status === 'live' ? { live: 'true', limit: pageSize, offset } : { status, limit: pageSize, offset } });
          return { data: r.items, total: r.total, success: true };
        }}
        pagination={{ pageSize: 50, showSizeChanger: false }}
        columns={[
          {
            title: 'Annonce',
            dataIndex: 'listing',
            render: (_, p) => (
              <Space orientation="vertical" size={0}>
                <a href={`${env.NEXT_PUBLIC_SITE_URL}/${p.listing.rubric}/annonce/${p.listing.slug}`} target="_blank" rel="noreferrer">
                  {p.listing.title}
                </a>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {RUBRICS[p.listing.rubric] ?? p.listing.rubric} · {p.listing.city}
                </Typography.Text>
              </Space>
            ),
          },
          { title: 'Type', dataIndex: 'kind', render: (_, p) => <><Tag color={KIND[p.kind].color}>{KIND[p.kind].label}</Tag>{p.listing.isExample && <Tooltip title="Annonce d’exemple : le site écrit « Exemple », jamais « Sponsorisé » ni « Sélection Wisal »."><Tag>Exemple</Tag></Tooltip>}</> },
          { title: 'Priorité', dataIndex: 'priority', width: 80 },
          { title: 'Période', dataIndex: 'startsAt', render: (_, p) => `${fmtDateTime(p.startsAt)} → ${fmtDateTime(p.endsAt)}` },
          {
            title: 'Diffusion',
            dataIndex: 'live',
            render: (_, p) =>
              p.live ? <Tag color="success">En ligne</Tag> : !p.eligible ? <Tooltip title="Annonce expirée ou non publiée : retirée automatiquement de l’encart"><Tag color="warning">Inéligible</Tag></Tooltip> : <Tag>{p.status === 'paused' ? 'En pause' : p.status === 'ended' ? 'Terminée' : 'Programmée'}</Tag>,
          },
          { title: 'Affichages', dataIndex: 'impressions', render: (_, p) => fmtNumber(p.impressions) },
          { title: 'Clics', dataIndex: 'clicks', render: (_, p) => `${fmtNumber(p.clicks)}${p.impressions ? ` (${((p.clicks / p.impressions) * 100).toFixed(1)} %)` : ''}` },
          {
            title: '',
            valueType: 'option',
            render: (_, p) => [
              <PromotionForm key="e" initial={p} trigger={<a>Modifier</a>} onSaved={reload} />,
              p.status === 'active' ? <a key="p" onClick={() => patch.mutate({ id: p.id, status: 'paused' })}>Pause</a> : p.status === 'paused' ? <a key="r" onClick={() => resume.mutate(p)}>Reprendre</a> : null,
              p.status !== 'ended' && (
                <Popconfirm key="x" title="Arrêter cette mise en avant ?" okText="Arrêter" cancelText="Annuler" onConfirm={() => patch.mutateAsync({ id: p.id, status: 'ended' })}>
                  <a>Arrêter</a>
                </Popconfirm>
              ),
              <Popconfirm key="d" title="Supprimer définitivement (statistiques comprises) ?" okText="Supprimer" okButtonProps={{ danger: true }} cancelText="Annuler" onConfirm={() => del.mutateAsync(p.id)}>
                <a style={{ color: '#cf1322' }}>Supprimer</a>
              </Popconfirm>,
            ],
          },
        ]}
      />
    </PageContainer>
  );
}
