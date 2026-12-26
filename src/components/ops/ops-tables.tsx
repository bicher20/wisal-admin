'use client';

import { type ActionType } from '@ant-design/pro-components';
import { ProTable } from '@/components/pro-table';
import { Button, Input, Space, Tag, Typography } from 'antd';
import { Select } from '@/components/select';
import { useRef, useState } from 'react';
import { ExportButton, useBulk } from '@/components/content/shared';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';

/**
 * Vues d'ensemble de l'équipe ajoutées par ADMIN-CRUD-2 : recherche, filtres, export CSV (filtres ou sélection)
 * et actions groupées quand l'action appartient à l'équipe.
 */

// ======================================================================= Candidatures (lecture + export)

type Application = { id: string; status: string; createdAt: string; statusChangedAt: string; listingTitle: string; transaction: string; city: string; organizationName: string | null; candidateName: string; candidateEmail: string };
const APPLICATION_STATUS: Record<string, { label: string; color: string }> = {
  submitted: { label: 'Envoyée', color: 'blue' },
  viewed: { label: 'Vue', color: 'geekblue' },
  shortlisted: { label: 'Présélectionnée', color: 'cyan' },
  interview: { label: 'Entretien', color: 'purple' },
  offer: { label: 'Proposition', color: 'lime' },
  hired: { label: 'Recrutée', color: 'success' },
  rejected: { label: 'Non retenue', color: 'default' },
  withdrawn: { label: 'Retirée', color: 'default' },
};

/** Candidatures (Emploi, Campus) : vue minimisée — sans lettre, CV ni note du recruteur ; les décisions restent au recruteur. */
export function JobApplications() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string | undefined>();
  const [selected, setSelected] = useState<string[]>([]);
  const filters = { q: q || undefined, status };
  return (
    <ProTable<Application>
      rowKey="id"
      search={false}
      headerTitle="Candidatures envoyées sur Wisal"
      options={{ reload: true, density: false, setting: false }}
      params={filters}
      rowSelection={{ selectedRowKeys: selected, onChange: (k) => setSelected(k as string[]) }}
      tableAlertRender={false}
      toolBarRender={() => [<ExportButton key="csv" path="/api/admin/ops/job-applications/export.csv" filters={filters} selected={selected} name="candidatures" testId="export-applications" />]}
      toolbar={{
        filter: (
          <Space wrap>
            <Input.Search allowClear placeholder="Offre, candidat, structure" style={{ width: 240 }} onSearch={(v) => setQ(v.trim())} />
            <Select allowClear placeholder="Statut" style={{ width: 170 }} value={status} onChange={setStatus} options={Object.entries(APPLICATION_STATUS).map(([value, s]) => ({ value, label: s.label }))} />
          </Space>
        ),
      }}
      request={async (params) => {
        const pageSize = params.pageSize ?? 20;
        const r = await api<{ items: Application[]; total: number }>('/api/admin/ops/job-applications', { query: { ...filters, limit: pageSize, offset: ((params.current ?? 1) - 1) * pageSize } });
        return { data: r.items, total: r.total, success: true };
      }}
      pagination={{ defaultPageSize: 20, showSizeChanger: true, showTotal: (t) => `${t} candidature(s)` }}
      columns={[
        { title: 'Envoyée le', dataIndex: 'createdAt', width: 150, render: (_, a) => fmtDateTime(a.createdAt) },
        { title: 'Offre', dataIndex: 'listingTitle', ellipsis: true, render: (_, a) => `${a.listingTitle} · ${a.city}` },
        { title: 'Structure', dataIndex: 'organizationName', ellipsis: true, render: (_, a) => a.organizationName ?? '—' },
        { title: 'Candidat', dataIndex: 'candidateName', render: (_, a) => <Space orientation="vertical" size={0}><span>{a.candidateName}</span><Typography.Text type="secondary" style={{ fontSize: 12 }}>{a.candidateEmail}</Typography.Text></Space> },
        { title: 'Statut', dataIndex: 'status', width: 140, render: (_, a) => <Tag color={APPLICATION_STATUS[a.status]?.color}>{APPLICATION_STATUS[a.status]?.label ?? a.status}</Tag> },
      ]}
    />
  );
}

// ======================================================================= Inscriptions Academy

type Registration = { id: string; status: string; createdAt: string; paidOnline: boolean; paymentDueAt: string | null; courseTitle: string; organizationName: string; sessionStartsAt: string | null; sessionCity: string | null; participantName: string; participantEmail: string; participantPhone: string };
export const REGISTRATION_STATUS: Record<string, { label: string; color: string }> = {
  pending_payment: { label: 'Paiement attendu', color: 'gold' },
  confirmed: { label: 'Confirmée', color: 'success' },
  waitlisted: { label: 'Liste d’attente', color: 'blue' },
  attended: { label: 'Présent', color: 'cyan' },
  no_show: { label: 'Absent', color: 'orange' },
  cancelled: { label: 'Annulée', color: 'default' },
};
type RegAction = 'confirmed' | 'attended' | 'no_show' | 'cancelled';
const REG_ACTION: Record<RegAction, string> = { confirmed: 'Confirmer', attended: 'Pointer présents', no_show: 'Pointer absents', cancelled: 'Annuler' };

/** Inscriptions de toutes les formations : filtres, export, pointage et annulation groupés (formations gérées par l'équipe). */
export function AcademyRegistrations() {
  const ref = useRef<ActionType>(null);
  const bulk = useBulk();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string | undefined>();
  const [selected, setSelected] = useState<string[]>([]);
  const filters = { q: q || undefined, status };
  return (
    <>
      {selected.length > 0 && (
        <Space wrap style={{ marginBottom: 12 }} data-testid="bulk-bar">
          <Typography.Text strong>{selected.length} sélectionnée(s)</Typography.Text>
          {(Object.keys(REG_ACTION) as RegAction[]).map((a) => (
            <Button
              key={a}
              size="small"
              danger={a === 'cancelled'}
              onClick={() =>
                bulk({
                  title: `${REG_ACTION[a]} : ${selected.length} inscription(s) ?`,
                  content: a === 'cancelled' ? 'Les participants sont prévenus ; une place libérée profite à la liste d’attente.' : 'Seules les formations organisées par Wisal sont modifiables par l’équipe ; les autres restent à l’organisme.',
                  okText: REG_ACTION[a],
                  danger: a === 'cancelled',
                  path: '/api/admin/ops/academy-registrations/bulk',
                  body: () => ({ ids: selected, status: a }),
                  onDone: () => {
                    setSelected([]);
                    ref.current?.reload();
                  },
                })
              }
            >
              {REG_ACTION[a]}
            </Button>
          ))}
          <Button size="small" type="link" onClick={() => setSelected([])}>
            Désélectionner
          </Button>
        </Space>
      )}
      <ProTable<Registration>
        actionRef={ref}
        rowKey="id"
        search={false}
        headerTitle="Inscriptions (toutes formations)"
        options={{ reload: true, density: false, setting: false }}
        params={filters}
        rowSelection={{ selectedRowKeys: selected, onChange: (k) => setSelected(k as string[]) }}
        tableAlertRender={false}
        toolBarRender={() => [<ExportButton key="csv" path="/api/admin/ops/academy-registrations/export.csv" filters={filters} selected={selected} name="inscriptions" testId="export-registrations" />]}
        toolbar={{
          filter: (
            <Space wrap>
              <Input.Search allowClear placeholder="Formation, participant" style={{ width: 240 }} onSearch={(v) => setQ(v.trim())} />
              <Select allowClear placeholder="Statut" style={{ width: 170 }} value={status} onChange={setStatus} options={Object.entries(REGISTRATION_STATUS).map(([value, s]) => ({ value, label: s.label }))} />
            </Space>
          ),
        }}
        request={async (params) => {
          const pageSize = params.pageSize ?? 20;
          const r = await api<{ items: Registration[]; total: number }>('/api/admin/ops/academy-registrations', { query: { ...filters, limit: pageSize, offset: ((params.current ?? 1) - 1) * pageSize } });
          return { data: r.items, total: r.total, success: true };
        }}
        pagination={{ defaultPageSize: 20, showSizeChanger: true, showTotal: (t) => `${t} inscription(s)` }}
        columns={[
          { title: 'Inscrit le', dataIndex: 'createdAt', width: 150, render: (_, r) => fmtDateTime(r.createdAt) },
          { title: 'Formation', dataIndex: 'courseTitle', ellipsis: true, render: (_, r) => <Space orientation="vertical" size={0}><span>{r.courseTitle}</span><Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.organizationName}{r.sessionStartsAt ? ` · ${fmtDateTime(r.sessionStartsAt)}` : ''}{r.sessionCity ? ` · ${r.sessionCity}` : ''}</Typography.Text></Space> },
          { title: 'Participant', dataIndex: 'participantName', render: (_, r) => <Space orientation="vertical" size={0}><span>{r.participantName}</span><Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.participantEmail}</Typography.Text></Space> },
          { title: 'Paiement', dataIndex: 'paidOnline', width: 110, render: (_, r) => (r.paidOnline ? <Tag color="success">Payée en ligne</Tag> : '—') },
          { title: 'Statut', dataIndex: 'status', width: 150, render: (_, r) => <Tag color={REGISTRATION_STATUS[r.status]?.color}>{REGISTRATION_STATUS[r.status]?.label ?? r.status}</Tag> },
        ]}
      />
    </>
  );
}
