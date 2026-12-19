'use client';

import { PageContainer, ProTable, type ActionType } from '@ant-design/pro-components';
import { Alert, App, Button, Descriptions, Drawer, Input, InputNumber, Segmented, Select, Space, Tag, Tooltip, Typography } from 'antd';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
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

function Detail({ l, onDone }: { l: ModListing; onDone: () => void }) {
  const { modal } = App.useApp();
  const show = useDisplay();
  const [reason, setReason] = useState('');
  const [days, setDays] = useState<number | null>(7);
  const decide = useAction((v: { decision: 'approve' | 'reject'; reason?: string }) => api(`/api/admin/moderation/listings/${l.id}/decision`, { body: v }), {
    success: (r) => ((r as { status?: string }).status === 'published' ? 'Annonce publiée' : 'Annonce refusée'),
    invalidate: [['overview']],
    onSuccess: onDone,
  });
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
          { key: 'm', label: 'Contact', children: l.contactMode === 'wisal' ? 'Via l’équipe Wisal' : 'Direct (téléphone visible)' },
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
      {l.status === 'published' && (
        <a href={`${env.NEXT_PUBLIC_SITE_URL}/${l.rubric}/annonce/${l.slug}`} target="_blank" rel="noreferrer">
          Voir sur le site
        </a>
      )}
      {l.status === 'pending_review' && (
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Button type="primary" block loading={decide.isPending} onClick={() => decide.mutate({ decision: 'approve' })}>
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
        <Select
          value={l.contactMode}
          style={{ width: '100%' }}
          loading={contact.isPending}
          onChange={(m) => contact.mutate(m)}
          options={[
            { value: 'wisal', label: 'Via l’équipe Wisal (recommandé)' },
            { value: 'direct', label: 'Direct : téléphone de l’annonceur visible' },
          ]}
        />
      </Space>
    </Space>
  );
}

/** File de modération des annonces (Immo, Transfer…) : approuver, refuser avec motif, mettre en avant. */
export function ListingsModeration({ title = 'Modération des annonces', fixedRubric, embedded }: { title?: string; fixedRubric?: string; embedded?: boolean }) {
  const ref = useRef<ActionType>(null);
  const [status, setStatus] = useState<(typeof STATUSES)[number]>('pending_review');
  const [rubricChoice, setRubric] = useState<string | undefined>();
  const rubric = fixedRubric ?? rubricChoice;
  const [open, setOpen] = useState<ModListing | null>(null);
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
          fixedRubric ? null : <Select key="r" allowClear placeholder="Toutes les rubriques" style={{ width: 180 }} value={rubric} onChange={setRubric} options={Object.entries(RUBRICS).map(([value, label]) => ({ value, label }))} />,
        ]}
        request={async (params) => {
          const p = pageQuery(params);
          const items = (await api<{ items: ModListing[] }>('/api/admin/moderation/listings', { query: { status, rubric, limit: p.limit, offset: p.offset } })).items;
          return pageResult(items, p.current, p.pageSize);
        }}
        pagination={{ pageSize: 20, showSizeChanger: false }}
        onRow={(l) => ({ onClick: () => setOpen(l), style: { cursor: 'pointer' } })}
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
      <Drawer open={!!open} onClose={() => setOpen(null)} size={520} title={open?.title}>
        {open && (
          <Detail
            l={open}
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
