'use client';

import { type ActionType } from '@ant-design/pro-components';
import { ProTable } from '@/components/pro-table';
import { App, Button, Drawer, Input, Segmented, Space, Tag, Typography } from 'antd';
import { Select } from '@/components/select';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { EXPERIENCE_LEVELS, RUBRIC_SPECS, type ListingRubric } from '@/lib/content-fields';
import { fmtDateTime, fmtMad } from '@/lib/format';
import { LISTING_STATUS } from '@/lib/labels';
import { hasUnconfirmedPin } from '@/components/geo/location-picker';
import { ExampleTag } from '@/components/example-tag';
import { ListingCreate, ListingEditor, type ContentListing } from './listing-editor';
import { rowsSeen, SelectedBar, trashDuration, useBulk, useCsvDownload, useTrashDays } from './shared';
import { useRubricLists } from './use-taxonomy';

const STATUSES = ['draft', 'pending_review', 'published', 'rejected', 'expired', 'archived'] as const;
type BulkAction = 'publish' | 'unpublish' | 'archive' | 'trash' | 'restore';
const BULK_LABEL: Record<BulkAction, string> = { publish: 'Publier', unpublish: 'Retirer du site', archive: 'Archiver', trash: 'Mettre à la corbeille', restore: 'Restaurer' };

/**
 * Gestion complète des annonces d'une rubrique par l'équipe : recherche et filtres, création au nom d'un compte,
 * fiche éditable (photos, position), publication/retrait/correction, corbeille, actions groupées, export CSV.
 * `levels` restreint la vue Campus (stages : student, premiers emplois : junior).
 */
export function ContentListings({ rubric, levels, title, leadId, onLeadOpened }: { rubric: ListingRubric; levels?: (keyof typeof EXPERIENCE_LEVELS)[]; title?: string; /** Demande d'après laquelle créer une annonce : la création s'ouvre tout de suite, une seule fois. */ leadId?: string; onLeadOpened?: () => void }) {
  const { modal } = App.useApp();
  const runBulk = useBulk();
  const spec = RUBRIC_SPECS[rubric];
  const lists = useRubricLists(rubric, spec);
  const ref = useRef<ActionType>(null);
  const csv = useCsvDownload();
  const [view, setView] = useState<'exclude' | 'only'>('exclude');
  const [status, setStatus] = useState<string | undefined>();
  const [transaction, setTransaction] = useState<string | undefined>();
  const [category, setCategory] = useState<string | undefined>();
  const [level, setLevel] = useState<string | undefined>(levels?.length === 1 ? levels[0] : undefined);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | 'new' | null>(leadId ? 'new' : null);
  const [from, setFrom] = useState(leadId);
  useEffect(() => {
    if (leadId) onLeadOpened?.();
  }, [leadId, onLeadOpened]);
  // #61 : épingle posée mais non confirmée → avertissement avant de fermer la fiche (elle reste en brouillon local)
  const closeDrawer = () => {
    if (!hasUnconfirmedPin()) return setOpen(null);
    modal.confirm({
      title: 'Épingle non confirmée',
      content: 'La position placée sur la carte n’est pas confirmée. Elle reste en brouillon sur cet ordinateur : vous la retrouverez en rouvrant la fiche.',
      okText: 'Fermer quand même',
      cancelText: 'Rester sur la fiche',
      onOk: () => setOpen(null),
    });
  };
  const [selected, setSelected] = useState<string[]>([]);
  /** Lignes cochées, telles qu'affichées : relues avant de publier. */
  const [rows, setRows] = useState<ContentListing[]>([]);
  const trashDays = useTrashDays();
  const filters = { rubric, status, transaction, category, experienceLevel: level, q: q || undefined, trash: view };
  const reload = () => ref.current?.reload();

  const bulk = (action: BulkAction) =>
    runBulk({
      title: `${BULK_LABEL[action]} ${selected.length} annonce(s) ?`,
      content: action === 'trash' ? `Retirées du site, restaurables pendant ${trashDuration(trashDays)} depuis la corbeille.` : action === 'publish' ? 'Les annonces sans photo (Immobilier, Cession) ne seront pas publiées.' : undefined,
      okText: BULK_LABEL[action],
      danger: action === 'trash',
      check: action === 'publish' ? () => rowsSeen(rows, '/api/admin/content/listings') : undefined,
      path: '/api/admin/content/listings/bulk',
      body: () => ({ ids: selected, action }),
      onDone: () => {
        setSelected([]);
        reload();
      },
    });

  return (
    <>
      <SelectedBar count={selected.length} onClear={() => setSelected([])}>
        {(view === 'only' ? (['restore'] as const) : (['publish', 'unpublish', 'archive', 'trash'] as const)).map((a) => (
          <Button key={a} size="small" danger={a === 'trash'} onClick={() => bulk(a)} data-testid={`bulk-${a}`}>
            {BULK_LABEL[a]}
          </Button>
        ))}
      </SelectedBar>
      <ProTable<ContentListing>
        actionRef={ref}
        rowKey="id"
        search={false}
        headerTitle={title ?? `Annonces ${spec.label}`}
        options={{ reload: true, density: false, setting: false }}
        params={filters}
        rowSelection={{ selectedRowKeys: selected, onChange: (k, r) => { setSelected(k as string[]); setRows(r.filter(Boolean)); } }}
        tableAlertRender={false}
        toolBarRender={() => [
          <Segmented
            key="v"
            value={view}
            onChange={(v) => {
              setView(v as typeof view);
              setSelected([]);
            }}
            options={[
              { value: 'exclude', label: 'Annonces' },
              { value: 'only', label: 'Corbeille' },
            ]}
          />,
          <Button key="csv" loading={csv.loading} onClick={() => csv.download('/api/admin/content/listings/export.csv', filters, `annonces-${rubric}.csv`)} data-testid="export-csv">
            Exporter (CSV)
          </Button>,
          <Button key="new" type="primary" onClick={() => { setFrom(undefined); setOpen('new'); }} data-testid="new-listing">
            Nouvelle annonce
          </Button>,
        ]}
        request={async (params) => {
          const pageSize = params.pageSize ?? 20;
          const r = await api<{ items: ContentListing[]; total: number }>('/api/admin/content/listings', { query: { ...filters, limit: pageSize, offset: ((params.current ?? 1) - 1) * pageSize } });
          return { data: r.items, total: r.total, success: true };
        }}
        pagination={{ defaultPageSize: 20, showSizeChanger: true, pageSizeOptions: [20, 50, 100], showTotal: (t) => `${t} annonce(s)` }}
        onRow={(l) => ({ onClick: () => setOpen(l.id), style: { cursor: 'pointer' } })}
        toolbar={{
          filter: (
            <Space wrap>
              <Input.Search allowClear placeholder="Titre, ville, email de l’annonceur…" style={{ width: 260 }} onSearch={(v) => setQ(v.trim())} data-testid="listing-search" />
              <Select allowClear placeholder="Statut" style={{ width: 150 }} value={status} onChange={setStatus} options={STATUSES.map((s) => ({ value: s, label: LISTING_STATUS[s]!.label }))} />
              <Select allowClear placeholder={spec.transactionLabel} style={{ width: 170 }} value={transaction} onChange={setTransaction} options={Object.entries(lists.transactions).map(([value, label]) => ({ value, label }))} />
              <Select allowClear placeholder={spec.categoryLabel} style={{ width: 190 }} value={category} onChange={setCategory} options={Object.entries(lists.categories).map(([value, label]) => ({ value, label }))} />
              {rubric === 'career' && (
                <Select allowClear placeholder="Niveau" style={{ width: 190 }} value={level} onChange={setLevel} options={Object.entries(EXPERIENCE_LEVELS).filter(([k]) => !levels || levels.includes(k as keyof typeof EXPERIENCE_LEVELS)).map(([value, label]) => ({ value, label }))} />
              )}
            </Space>
          ),
        }}
        // Titre toujours lisible : sous cette largeur, le tableau défile au lieu d'écraser la colonne sans largeur fixe
        scroll={{ x: 1190 }}
        columns={[
          { title: 'Titre', dataIndex: 'title', width: 280, ellipsis: true, render: (_, l) => <><a title={l.title}>{l.title}</a><ExampleTag row={l} /></> },
          { title: spec.transactionLabel, dataIndex: 'transaction', width: 150, render: (_, l) => lists.transactions[l.transaction] ?? l.transaction },
          { title: 'Ville', dataIndex: 'city', width: 120 },
          { title: 'Annonceur', dataIndex: 'ownerEmail', width: 200, ellipsis: true, render: (_, l) => <Typography.Text ellipsis title={l.ownerEmail}>{l.organizationName ?? l.ownerName}</Typography.Text> },
          ...(rubric === 'career' ? [] : [{ title: 'Prix', dataIndex: 'price', width: 130, render: (_: unknown, l: ContentListing) => fmtMad(l.price) }]),
          { title: 'Statut', dataIndex: 'status', width: 130, render: (_, l) => (l.trashId ? <Tag color="error">Corbeille</Tag> : <Tag color={LISTING_STATUS[l.status]?.color}>{LISTING_STATUS[l.status]?.label ?? l.status}</Tag>) },
          { title: 'Mise à jour', dataIndex: 'updatedAt', width: 140, render: (_, l) => fmtDateTime(l.updatedAt) },
        ]}
      />
      <Drawer open={open !== null} onClose={closeDrawer} size={760} title={open === 'new' ? `Nouvelle annonce ${spec.label}` : 'Annonce'} destroyOnHidden>
        {open === 'new' && (
          <ListingCreate
            rubric={rubric}
            leadId={from}
            onCreated={(id) => {
              setFrom(undefined);
              reload();
              setOpen(id);
            }}
          />
        )}
        {open && open !== 'new' && <ListingEditor id={open} onChanged={reload} />}
      </Drawer>
    </>
  );
}
