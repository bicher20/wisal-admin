'use client';

import { BellOutlined, FlagFilled } from '@ant-design/icons';
import type { ProColumns } from '@ant-design/pro-components';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Alert, Badge, Button, Grid, Input, Space, Tag, Tooltip, Typography } from 'antd';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { ExportButton, useBulk } from '@/components/content/shared';
import { FirstResponseTag } from '@/components/crm/first-response';
import { deadline, leadContact } from '@/components/crm/lead-contact';
import { IgnoredFilters, LeadFilterBar } from '@/components/crm/lead-filter-bar';
import { TRANSFERRED } from '@/components/crm/stage-change-modal';
import { useLostReasons, useStages } from '@/components/crm/use-crm';
import { ExampleTag } from '@/components/example-tag';
import { PageContainer } from '@/components/page-container';
import { ProTable } from '@/components/pro-table';
import { Select } from '@/components/select';
import { CrmLabelTags } from '@/components/tags/crm-label-select';
import { api, errorMessage } from '@/lib/api';
import { BRAND } from '@/lib/brand';
import { useDisplay } from '@/lib/display';
import { fmtDateTime } from '@/lib/format';
import { LEAD_RUBRICS, LEAD_TYPES } from '@/lib/labels';
import { filtersIgnored, filtersToApi, useLeadFilters } from '@/lib/lead-filters';
import { useCrmStaff } from '@/lib/staff';
import { pageQuery, pageResultWithTotal } from '@/lib/table';
import type { Lead } from '@/lib/types';

/** Recherche libre : un nom ou un numéro ne va jamais dans l'adresse. Gardée le temps de la visite, pour le retour d'une fiche. */
let lastSearch = '';
const SORTS = { ascend: 'first_response_asc', descend: 'first_response_desc' } as const;
const PAGE_SIZE = 20;

/** Ce qui presse : rappel de l'équipe ou première réponse attendue. */
function Due({ lead }: { lead: Lead }) {
  const d = deadline(lead);
  if (!d) return <Badge status={lead.closedAt ? 'default' : 'success'} text={lead.closedAt ? 'Close' : 'Contacté'} />;
  return (
    <Tooltip title={d.kind === 'followUp' ? lead.followUpNote : undefined}>
      <span>{d.kind === 'followUp' ? <><BellOutlined aria-hidden style={d.late ? { color: BRAND.danger } : undefined} /> {d.text}</> : <Badge status={d.late ? 'error' : 'processing'} text={d.text} styles={{ root: { whiteSpace: 'normal' } }} />}</span>
    </Tooltip>
  );
}

const StageTags = ({ lead: l }: { lead: Lead }) => (
  <Space wrap size={4}>
    <Tag color={l.stageKind === 'won' ? 'success' : l.stageKind === 'lost' ? 'default' : 'blue'}>{l.stageLabel}</Tag>
    <CrmLabelTags labels={l.labels} />
  </Space>
);

function LeadsTable() {
  const { leadType } = useDisplay();
  const { filters, page, sort, set, replace, paginate } = useLeadFilters();
  const stages = useStages();
  const staff = useCrmStaff();
  const lost = useLostReasons();
  const bulk = useBulk();
  const wide = Grid.useBreakpoint().md !== false;
  const [search, setSearch] = useState(lastSearch);
  const [selected, setSelected] = useState<string[]>([]);
  const [assignee, setAssignee] = useState<string | undefined>();
  const [stage, setStage] = useState<string | undefined>();
  const [lostReason, setLostReason] = useState<string | undefined>();
  const stageKind = (stages.data ?? []).find((s) => s.key === stage)?.kind;
  const query = { q: search || undefined, ...filtersToApi(filters) };
  const p = pageQuery({ current: page, pageSize: PAGE_SIZE });
  // L'API du CRM renvoie le vrai total : pagination exacte (repli sur l'estimation si absent)
  const list = useQuery({ queryKey: ['leads', 'liste', query, page, sort], placeholderData: keepPreviousData, queryFn: () => api<{ items: Lead[]; total?: number }>('/api/admin/crm/leads', { query: { ...query, sort, limit: p.limit, offset: p.offset } }) });
  const rows = pageResultWithTotal(list.data ?? { items: [], total: 0 }, page, PAGE_SIZE);
  const done = () => {
    setSelected([]);
    void list.refetch();
  };
  const columns: ProColumns<Lead>[] = [
    {
      title: 'Demandeur',
      dataIndex: 'requester',
      width: 195,
      render: (_, l) => {
        const c = leadContact(l);
        return (
          <Space orientation="vertical" size={0}>
            <Space size={6}>
              <Link href={`/crm/${l.id}`}>
                <Typography.Text strong>{c.name}</Typography.Text>
              </Link>
              {!!l.priority && <Tooltip title="Prioritaire"><FlagFilled aria-label="Prioritaire" style={{ color: BRAND.accent }} /></Tooltip>}
            </Space>
            <Typography.Text type="secondary" style={{ fontSize: 14 }}>
              {wide ? [c.phone, c.email].filter(Boolean).join(' · ') : [leadType(l.type, LEAD_TYPES), l.city].filter(Boolean).join(' · ')}
            </Typography.Text>
            {c.guest && <Tag color="gold">Sans connexion</Tag>}
            {!wide && (
              <>
                <StageTags lead={l} />
                <Due lead={l} />
              </>
            )}
          </Space>
        );
      },
    },
    {
      title: 'Demande',
      dataIndex: 'reference',
      responsive: ['md'],
      width: 195,
      render: (_, l) => (
        <Space orientation="vertical" size={0}>
          <span>{leadType(l.type, LEAD_TYPES)}</span>
          <Typography.Text type="secondary" style={{ fontSize: 14 }}>
            {[LEAD_RUBRICS[l.rubric] ?? l.rubric, l.city].filter(Boolean).join(' · ')}
          </Typography.Text>
          <span>
            <Typography.Text type="secondary" copyable={{ text: l.reference }} style={{ fontSize: 14 }}>{l.reference}</Typography.Text>
            <ExampleTag row={l} />
          </span>
        </Space>
      ),
    },
    {
      title: 'Étape',
      dataIndex: 'stage',
      responsive: ['md'],
      width: 130,
      render: (_, l) => <StageTags lead={l} />,
    },
    { title: 'À faire', dataIndex: 'due', responsive: ['md'], width: 170, render: (_, l) => <Due lead={l} /> },
    { title: 'Responsable', dataIndex: 'assignee', responsive: ['md'], width: 120, render: (_, l) => staff.name(l.assigneeId) },
    {
      // Tri côté serveur (paramètre `sort` de l'API) : délai en heures ouvrées, demandes sans réponse en dernier
      title: '1re réponse',
      dataIndex: 'firstResponseMinutes',
      responsive: ['md'],
      sorter: true,
      sortOrder: sort === SORTS.ascend ? 'ascend' : sort === SORTS.descend ? 'descend' : null,
      tooltip: 'Délai en heures ouvrées entre la demande et le premier appel, e-mail ou WhatsApp enregistré.',
      render: (_, l) => <FirstResponseTag lead={l} />,
      width: 115,
    },
    { title: 'Créée le', dataIndex: 'createdAt', responsive: ['md'], render: (_, l) => fmtDateTime(l.createdAt), width: 100 },
  ];
  return (
    <>
      <LeadFilterBar
        filters={filters}
        set={set}
        replace={replace}
        withStage
        search={
          <Input.Search
            aria-label="Rechercher une demande"
            placeholder="Nom, email, téléphone, référence"
            allowClear
            defaultValue={search}
            style={{ width: 290 }}
            onSearch={(v) => {
              lastSearch = v.trim();
              setSearch(lastSearch);
              if (page > 1) paginate(1, sort);
            }}
          />
        }
      />
      {list.data && filtersIgnored(filters, list.data.items) && <IgnoredFilters />}
      {list.error && <Alert type="error" showIcon style={{ marginBottom: 12 }} title="Chargement impossible" description={errorMessage(list.error)} />}
      <ProTable<Lead>
        rowKey="id"
        columns={columns}
        search={false}
        dataSource={rows.data}
        loading={list.isFetching && (list.isPending || list.isPlaceholderData)}
        onChange={(at, _f, sorter, extra) => {
          const order = Array.isArray(sorter) ? undefined : sorter.order;
          if (extra.action === 'sort') paginate(1, order ? SORTS[order] : undefined);
          else if (extra.action === 'paginate') paginate(at.current ?? 1, sort);
        }}
        pagination={{ current: page, total: rows.total, pageSize: PAGE_SIZE, showSizeChanger: false, showTotal: (total) => `${total} demande${total > 1 ? 's' : ''}` }}
        options={{ reload: () => void list.refetch(), density: false, setting: false }}
        scroll={wide ? { x: 1050 } : undefined}
        headerTitle="Demandes"
        locale={{ emptyText: Object.values(query).some(Boolean) ? 'Aucune demande pour ces filtres.' : 'Aucune demande.' }}
        rowSelection={{ selectedRowKeys: selected, onChange: (k) => setSelected(k as string[]) }}
        tableAlertRender={false}
        toolBarRender={() => [<ExportButton key="csv" path="/api/admin/ops/leads/export.csv" filters={query} selected={selected} name="leads" testId="export-leads" />]}
        tableExtraRender={() =>
          selected.length > 0 && (
            <Space wrap data-testid="bulk-bar">
              <Typography.Text strong>{selected.length} sélectionnée(s)</Typography.Text>
              <Space.Compact>
                <Select allowClear placeholder="Attribuer à…" style={{ width: 200 }} value={assignee} onChange={setAssignee} options={[{ value: 'none', label: 'Personne (retirer)' }, ...staff.options]} />
                <Button disabled={!assignee} onClick={() => bulk({ title: `Attribuer ${selected.length} demande(s) ?`, okText: 'Attribuer', path: '/api/admin/ops/leads/bulk', body: () => ({ ids: selected, action: 'assign', assigneeId: assignee === 'none' ? null : assignee }), onDone: done })} data-testid="bulk-assign">
                  Attribuer
                </Button>
              </Space.Compact>
              <Space.Compact>
                <Select allowClear placeholder="Passer à l’étape…" style={{ width: 200 }} value={stage} onChange={setStage} options={(stages.data ?? []).filter((s) => s.active && s.key !== TRANSFERRED).map((s) => ({ value: s.key, label: s.label }))} />
                {stageKind === 'lost' && <Select placeholder="Motif de perte" style={{ width: 180 }} value={lostReason} onChange={setLostReason} options={(lost.data ?? []).filter((r) => r.active).map((r) => ({ value: r.key, label: r.label }))} />}
                <Button disabled={!stage || (stageKind === 'lost' && !lostReason)} onClick={() => bulk({ title: `Changer l’étape de ${selected.length} demande(s) ?`, content: stageKind && stageKind !== 'open' ? 'Elles seront closes. Pour l’aménagement et les travaux, le projet du client est clos aussi : lui et les professionnels sont prévenus.' : undefined, okText: 'Appliquer', path: '/api/admin/ops/leads/bulk', body: () => ({ ids: selected, action: 'stage', stage, ...(stageKind === 'lost' ? { lostReason } : {}) }), onDone: done })} data-testid="bulk-stage">
                  Appliquer
                </Button>
              </Space.Compact>
              {(stages.data ?? []).some((s) => s.key === TRANSFERRED) && <Typography.Text type="secondary" style={{ fontSize: 14 }}>Une transmission se fait demande par demande : elle nomme un partenaire accepté par le client.</Typography.Text>}
              <Button size="small" type="link" onClick={() => setSelected([])}>
                Désélectionner
              </Button>
            </Space>
          )
        }
      />
    </>
  );
}

export default function Page() {
  return (
    <PageContainer title="Toutes les demandes">
      <Suspense>
        <LeadsTable />
      </Suspense>
    </PageContainer>
  );
}
