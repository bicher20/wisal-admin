'use client';

import type { ActionType } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Descriptions, Drawer, Image, Input, InputNumber, Segmented, Skeleton, Space, Tag, Tooltip, Typography } from 'antd';
import { Select } from '@/components/select';
import { useRef, useState } from 'react';
import { api, ApiError, apiWithNewFields, errorMessage } from '@/lib/api';
import { RUBRIC_SPECS } from '@/lib/content-fields';
import { env } from '@/lib/env';
import { fmtDate, fmtDateTime, fmtMad } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { LISTING_STATUS, RUBRICS } from '@/lib/labels';
import { useDisplay } from '@/lib/display';
import { pageQuery, pageResult } from '@/lib/table';
import type { ModListing } from '@/lib/types';
import { ExampleTag } from '@/components/example-tag';

/** Motif principal du pré-tri, en clair. */
const PRESCREEN_LABEL: Record<string, string> = { duplicate: 'Doublon ?', contact_in_text: 'Coordonnées', banned_word: 'Mot interdit' };

const STATUSES = ['pending_review', 'published', 'rejected', 'expired', 'archived', 'draft'] as const;

/** Fiche complète lue à l'ouverture : photos, corbeille, et date de la version affichée (envoyée avec la décision). */
type ListingDetail = ModListing & { photoItems: { id: string; small: string; large: string }[]; trash?: { deletedAt: string } | null };

/** `row` absent : fiche ouverte par son seul identifiant (lien d'un signalement), quel que soit son statut. */
function Detail({ id, row, onDone }: { id: string; row?: ModListing; onDone: () => void }) {
  const q = useQuery({ queryKey: ['content-listing', id], staleTime: 0, queryFn: () => api<ListingDetail>(`/api/admin/content/listings/${id}`) });
  // Ouverte par un lien : les alertes du pré-tri ne sont que dans la file de modération (recherche par identifiant)
  const queued = useQuery({
    queryKey: ['moderation-row', id],
    enabled: !row && q.data?.status === 'pending_review',
    queryFn: async () => (await api<{ items: ModListing[] }>('/api/admin/moderation/listings', { query: { status: 'pending_review', q: id, limit: 1 } })).items.find((x) => x.id === id) ?? null,
  });
  const l: ModListing | undefined = q.data ? { ...(row ?? queued.data ?? undefined), ...q.data } : row;
  if (!l) {
    if (q.isPending) return <Skeleton active paragraph={{ rows: 8 }} />;
    const gone = q.error instanceof ApiError && q.error.status === 404;
    return (
      <Alert
        type={gone ? 'info' : 'error'}
        showIcon
        title={gone ? 'Annonce supprimée' : 'Chargement impossible'}
        description={gone ? 'Cette annonce n’existe plus : le signalement peut être classé.' : errorMessage(q.error)}
        action={gone ? undefined : <Button size="small" onClick={() => void q.refetch()}>Réessayer</Button>}
      />
    );
  }
  return <Sheet l={l} detail={q.data} error={q.error} reload={() => void q.refetch()} onDone={onDone} />;
}

function Sheet({ l, detail, error, reload, onDone }: { l: ModListing; detail?: ListingDetail; error: unknown; reload: () => void; onDone: () => void }) {
  const { modal, message } = App.useApp();
  const show = useDisplay();
  const [reason, setReason] = useState('');
  const [days, setDays] = useState<number | null>(7);
  const decide = useAction((v: { decision: 'approve' | 'reject'; reason?: string }) => apiWithNewFields(`/api/admin/moderation/listings/${l.id}/decision`, { body: { ...v, updatedAt: l.updatedAt } }, ['updatedAt']), {
    success: (r) => ((r as { status?: string }).status === 'published' ? 'Annonce publiée' : 'Annonce refusée'),
    invalidate: [['overview']],
    onSuccess: onDone,
    // A01-10 : l'annonceur a modifié son annonce pendant la lecture : la nouvelle version s'affiche, rien n'est décidé
    onError: (e) => {
      if (!(e instanceof ApiError) || e.code !== 'LISTING_CHANGED') return false;
      reload();
      void message.warning('L’annonceur vient de modifier cette annonce. Elle a été rechargée : relisez-la avant de décider.', 6);
      return true;
    },
  });
  const photos = detail?.photoItems ?? [];
  const anonymous = l.rubric === 'transfer';
  const feature = useAction((d: number | null) => api(`/api/admin/moderation/listings/${l.id}/feature`, { body: { days: d } }), { success: 'Mise en avant mise à jour', onSuccess: onDone });
  const contact = useAction((mode: 'wisal' | 'direct') => api(`/api/admin/moderation/listings/${l.id}/contact-mode`, { body: { mode } }), { success: 'Mode de contact mis à jour', onSuccess: onDone });
  return (
    <Space orientation="vertical" style={{ width: '100%' }} size="large">
      <Descriptions
        column={1}
        size="small"
        bordered
        items={[
          { key: 'id', label: 'Identifiant', children: <Typography.Text copyable code>{l.id}</Typography.Text> },
          { key: 's', label: 'Statut', children: <Tag color={LISTING_STATUS[l.status]?.color}>{LISTING_STATUS[l.status]?.label ?? l.status}</Tag> },
          { key: 'r', label: 'Rubrique', children: RUBRICS[l.rubric] ?? l.rubric },
          { key: 'c', label: 'Ville', children: [l.district, l.city].filter(Boolean).join(', ') },
          { key: 'p', label: 'Prix', children: fmtMad(l.price) },
          { key: 't', label: 'Transaction / type', children: show.transactionCategory(l.rubric, l.transaction, l.category) },
          { key: 'm', label: 'Contact', children: anonymous || l.contactMode === 'wisal' ? 'Via l’équipe Wisal' : 'Direct (téléphone visible)' },
          { key: 'u', label: 'Mise à jour', children: fmtDateTime(l.updatedAt) },
          ...(l.rejectionReason ? [{ key: 'x', label: 'Motif de refus', children: l.rejectionReason }] : []),
          ...show.listingDetails(l.rubric, l.details).map((d) => ({ key: `d-${d.key}`, label: d.label, children: d.value })),
        ]}
      />
      {l.prescreen && l.prescreen.flags.length > 0 && (
        <Alert
          type={l.prescreen.score >= 60 ? 'warning' : 'info'}
          showIcon
          title={`Pré-tri automatique : score ${l.prescreen.score}`}
          description={
            <ul style={{ margin: 0, paddingInlineStart: 18 }}>
              {l.prescreen.flags.map((f, i) => (
                <li key={i}>{f.detail}</li>
              ))}
            </ul>
          }
        />
      )}
      <div>
        <Typography.Title level={5}>Description</Typography.Title>
        <Typography.Paragraph style={{ whiteSpace: 'pre-line' }}>{l.description}</Typography.Paragraph>
      </div>
      <div>
        <Typography.Title level={5}>Photos{detail ? ` (${photos.length})` : ''}</Typography.Title>
        {error && !detail ? (
          <Alert type="error" showIcon title="Photos non chargées" description={errorMessage(error)} action={<Button size="small" onClick={reload}>Réessayer</Button>} />
        ) : !detail ? (
          <Skeleton.Image active />
        ) : photos.length ? (
          <Image.PreviewGroup>
            <Space wrap>
              {photos.map((p, i) => (
                <Image key={p.id} src={p.small} alt={`Photo ${i + 1} de l’annonce`} width={104} height={78} style={{ objectFit: 'cover', borderRadius: 8 }} preview={{ src: p.large }} />
              ))}
            </Space>
          </Image.PreviewGroup>
        ) : (
          <Typography.Text type={RUBRIC_SPECS[l.rubric as keyof typeof RUBRIC_SPECS]?.photos ? 'warning' : 'secondary'}>Aucune photo.</Typography.Text>
        )}
        {anonymous && photos.length > 0 && <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>Cession anonyme : vérifiez qu’aucune photo ne montre d’enseigne, de visage ou d’adresse.</Typography.Paragraph>}
      </div>
      {detail?.trash && <Alert type="warning" showIcon title={`Dans la corbeille depuis le ${fmtDateTime(detail.trash.deletedAt)}`} description="Restaurez-la depuis la Corbeille avant toute décision." />}
      {l.status === 'published' && (
        <a href={`${env.NEXT_PUBLIC_SITE_URL}/${l.rubric}/annonce/${l.slug}`} target="_blank" rel="noreferrer">
          Voir sur le site
        </a>
      )}
      {l.status === 'pending_review' && !detail?.trash && (
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Button type="primary" block disabled={!detail} title={detail ? undefined : 'Les photos doivent être affichées avant d’approuver'} loading={decide.isPending} onClick={() => decide.mutate({ decision: 'approve' })}>
            Approuver et publier
          </Button>
          <Input.TextArea rows={3} placeholder="Motif du refus (envoyé à l’annonceur)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} showCount />
          <Button
            danger
            block
            disabled={reason.trim().length < 3}
            loading={decide.isPending}
            onClick={() => modal.confirm({ title: 'Refuser cette annonce ?', content: 'L’annonceur reçoit le motif et peut corriger son annonce.', okText: 'Refuser', cancelText: 'Annuler', okButtonProps: { danger: true }, onOk: () => decide.mutateAsync({ decision: 'reject', reason: reason.trim() }) })}
          >
            Refuser
          </Button>
        </Space>
      )}
      {l.status === 'published' && (
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Typography.Title level={5}>Mise en avant</Typography.Title>
          <Typography.Text type="secondary">{l.featuredUntil && new Date(l.featuredUntil) > new Date() ? `À la une jusqu’au ${fmtDate(l.featuredUntil)}` : 'Non mise en avant'}</Typography.Text>
          <Space.Compact>
            <InputNumber min={1} max={365} value={days} onChange={setDays} addonAfter="jours" />
            <Button loading={feature.isPending} onClick={() => feature.mutate(days)}>
              Mettre à la une
            </Button>
          </Space.Compact>
          {l.featuredUntil && (
            <Button size="small" onClick={() => feature.mutate(null)}>
              Retirer la mise en avant
            </Button>
          )}
        </Space>
      )}
      <Space orientation="vertical" style={{ width: '100%' }}>
        <Typography.Title level={5}>Mode de contact</Typography.Title>
        {anonymous && <Typography.Text type="secondary">Une cession reste anonyme : le contact passe toujours par l’équipe Wisal.</Typography.Text>}
        {(!anonymous || l.contactMode === 'direct') && <Select
          aria-label="Mode de contact" value={l.contactMode}
          style={{ width: '100%' }}
          loading={contact.isPending}
          onChange={(m) => contact.mutate(m)}
          options={[
            { value: 'wisal', label: 'Via l’équipe Wisal (recommandé)' },
            { value: 'direct', label: 'Direct : téléphone de l’annonceur visible', disabled: anonymous },
          ]}
        />}
      </Space>
    </Space>
  );
}

/**
 * File de modération des annonces (Immo, Transfer…) : approuver, refuser avec motif, mettre en avant.
 * `openId` : annonce à ouvrir d'emblée, tous statuts confondus (lien « Annonce … » d'un signalement, A10-6).
 */
export function ListingsModeration({ title = 'Modération des annonces', fixedRubric, embedded, openId }: { title?: string; fixedRubric?: string; embedded?: boolean; openId?: string }) {
  const ref = useRef<ActionType>(null);
  const [status, setStatus] = useState<(typeof STATUSES)[number]>('pending_review');
  const [rubricChoice, setRubric] = useState<string | undefined>();
  const rubric = fixedRubric ?? rubricChoice;
  const [open, setOpen] = useState<{ id: string; row?: ModListing } | null>(openId ? { id: openId } : null);
  const body = (
    <>
      <ProTable<ModListing>
        actionRef={ref}
        rowKey="id"
        search={false}
        options={{ reload: true, density: false, setting: false }}
        params={{ status, rubric }}
        toolBarRender={() => [
          <Segmented key="s" value={status} onChange={(v) => setStatus(v as typeof status)} options={STATUSES.map((s) => ({ value: s, label: LISTING_STATUS[s]!.label }))} />,
          fixedRubric ? null : <Select key="r" allowClear aria-label="Rubrique" placeholder="Toutes les rubriques" style={{ width: 180 }} value={rubric} onChange={setRubric} options={Object.entries(RUBRICS).map(([value, label]) => ({ value, label }))} />,
        ]}
        request={async (params) => {
          const p = pageQuery(params);
          const items = (await api<{ items: ModListing[] }>('/api/admin/moderation/listings', { query: { status, rubric, limit: p.limit, offset: p.offset } })).items;
          return pageResult(items, p.current, p.pageSize);
        }}
        pagination={{ pageSize: 20, showSizeChanger: false }}
        onRow={(l) => ({ onClick: () => setOpen({ id: l.id, row: l }), style: { cursor: 'pointer' } })}
        columns={[
          { title: 'Titre', dataIndex: 'title', ellipsis: true, render: (_, l) => <><a>{l.title}</a><ExampleTag row={l} /></> },
          {
            title: 'Pré-tri',
            dataIndex: 'prescreen',
            width: 130,
            render: (_, l) =>
              l.prescreen && l.prescreen.flags.length > 0 ? (
                <Tooltip title={l.prescreen.flags.map((f) => f.detail).join(' · ')}>
                  <Tag color={l.prescreen.score >= 60 ? 'orange' : 'blue'}>{PRESCREEN_LABEL[l.prescreen.flags[0]!.code] ?? 'À vérifier'}{l.prescreen.flags.length > 1 ? ` +${l.prescreen.flags.length - 1}` : ''}</Tag>
                </Tooltip>
              ) : l.prescreen ? (
                <Tag>RAS</Tag>
              ) : (
                '—'
              ),
          },
          { title: 'Rubrique', dataIndex: 'rubric', width: 100, render: (_, l) => RUBRICS[l.rubric] ?? l.rubric },
          { title: 'Ville', dataIndex: 'city', width: 140 },
          { title: 'Prix', dataIndex: 'price', width: 140, render: (_, l) => fmtMad(l.price) },
          { title: 'Mise à jour', dataIndex: 'updatedAt', width: 150, render: (_, l) => fmtDateTime(l.updatedAt) },
          { title: 'Contacts', dataIndex: 'contactsCount', width: 90 },
        ]}
      />
      <Drawer open={!!open} onClose={() => setOpen(null)} size={520} title={open?.row?.title ?? 'Annonce'} destroyOnHidden>
        {open && (
          <Detail
            key={open.id}
            id={open.id}
            row={open.row}
            onDone={() => {
              setOpen(null);
              ref.current?.reload();
            }}
          />
        )}
      </Drawer>
    </>
  );
  return embedded ? body : <PageContainer title={title}>{body}</PageContainer>;
}
