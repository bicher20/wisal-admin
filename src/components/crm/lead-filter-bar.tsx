'use client';

import { ClockCircleOutlined, DeleteOutlined, FlagOutlined, FieldTimeOutlined, UserOutlined } from '@ant-design/icons';
import { Alert, App, Button, Input, Popover, Space, Tooltip, Typography } from 'antd';
import { useState } from 'react';
import { Select } from '@/components/select';
import { useCrmLabels } from '@/components/tags/api';
import { filtersToQuery, parseFilters, readViews, writeViews, type LeadFilters, type SavedView } from '@/lib/lead-filters';
import { LEAD_RUBRICS } from '@/lib/labels';
import { useMe } from '@/lib/session';
import { useCrmStaff } from '@/lib/staff';
import { NOT_YET } from './consents';
import { useStages } from './use-crm';

type Props = { filters: LeadFilters; set: (patch: LeadFilters) => void; replace: (f: LeadFilters) => void };

/** Filtres rapides : ce qu'une petite équipe regarde chaque jour. */
const QUICK: { key: string; label: string; help: string; icon: React.ReactNode; on: LeadFilters }[] = [
  { key: 'rappel', label: 'Rappel dû', help: 'Le rappel posé par l’équipe est arrivé à sa date.', icon: <ClockCircleOutlined />, on: { followUp: 'due' } },
  { key: 'prioritaire', label: 'Prioritaires', help: 'Demandes marquées prioritaires par l’équipe.', icon: <FlagOutlined />, on: { priority: '1' } },
  { key: 'sans-reponse', label: 'Sans réponse', help: 'Aucun premier contact, et le délai de réponse est dépassé.', icon: <FieldTimeOutlined />, on: { overdue: '1' } },
  { key: 'moi', label: 'À moi', help: 'Demandes dont vous êtes responsable.', icon: <UserOutlined />, on: { assignee: 'me' } },
];

function QuickFilters({ filters, set }: Pick<Props, 'filters' | 'set'>) {
  return (
    <Space wrap size={8} role="group" aria-label="Filtres rapides">
      {QUICK.map((q) => {
        const [k, v] = Object.entries(q.on)[0] as [keyof LeadFilters, string];
        const active = k === 'overdue' ? !!filters.overdue : filters[k] === v;
        return (
          <Tooltip key={q.key} title={q.help}>
            <Button icon={q.icon} type={active ? 'primary' : 'default'} aria-pressed={active} onClick={() => set({ [k]: active ? undefined : v })}>
              {q.label}
            </Button>
          </Tooltip>
        );
      })}
    </Space>
  );
}

/** Vues enregistrées sur ce poste : un nom pour une combinaison de filtres. */
function Views({ filters, replace, account }: Pick<Props, 'filters' | 'replace'> & { account: string }) {
  const { message } = App.useApp();
  const [views, setViews] = useState<SavedView[]>(() => readViews(account));
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const query = filtersToQuery(filters);
  const current = views.find((v) => v.query === query);
  const keep = (next: SavedView[]) => {
    if (writeViews(account, next)) return setViews(next);
    void message.error('Ce navigateur refuse d’enregistrer la vue.');
  };
  const add = () => {
    const n = name.trim();
    if (!n || !query) return;
    keep([...views.filter((v) => v.name !== n), { name: n, query }].sort((a, b) => a.name.localeCompare(b.name, 'fr')));
    setName('');
    setOpen(false);
  };
  return (
    <Space.Compact className="crm-views">
      <Select
        aria-label="Vues enregistrées"
        placeholder="Mes vues"
        style={{ width: 170 }}
        value={current?.name}
        notFoundContent="Aucune vue. Choisissez des filtres, puis « Garder cette vue »."
        popupMatchSelectWidth={260}
        options={views.map((v) => ({ value: v.name, label: v.name }))}
        onChange={(n) => replace(parseFilters(new URLSearchParams(views.find((v) => v.name === n)?.query ?? '')))}
      />
      {current ? (
        <Tooltip title="Supprimer cette vue de ce poste">
          <Button icon={<DeleteOutlined />} aria-label={`Supprimer la vue « ${current.name} »`} onClick={() => keep(views.filter((v) => v !== current))} />
        </Tooltip>
      ) : (
        <Popover
          trigger="click"
          open={open}
          onOpenChange={setOpen}
          title="Garder ces filtres"
          content={
            <Space orientation="vertical">
              <Space.Compact>
                <Input aria-label="Nom de la vue" placeholder="Nom de la vue" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} onPressEnter={add} />
                <Button type="primary" disabled={!name.trim()} onClick={add}>
                  Garder
                </Button>
              </Space.Compact>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>Gardée sur ce poste, pour votre compte.</Typography.Text>
            </Space>
          }
        >
          <Button disabled={!query}>Garder cette vue</Button>
        </Popover>
      )}
    </Space.Compact>
  );
}

/** Filtres du CRM. `withStage` : liste seulement, le pipeline montre déjà les étapes. */
export function LeadFilterBar({ filters, set, replace, withStage, search }: Props & { withStage?: boolean; search?: React.ReactNode }) {
  const staff = useCrmStaff();
  const labels = useCrmLabels();
  const stages = useStages();
  const { data: me } = useMe();
  // Responsable demandé dans l'adresse : peut être un compte désactivé, absent des commerciaux proposés
  const people = [{ value: 'me', label: 'Moi' }, { value: 'none', label: 'Non attribuée' }, ...staff.options];
  if (filters.assignee && !people.some((p) => p.value === filters.assignee)) people.push({ value: filters.assignee, label: staff.name(filters.assignee) });
  const any = Object.values(filters).some(Boolean);
  return (
    <div className="crm-filters">
      <div className="crm-filters-row">
        <QuickFilters filters={filters} set={set} />
        {me?.id && <Views key={me.id} account={me.id} filters={filters} replace={replace} />}
      </div>
      <div className="crm-filters-row">
        {search}
        <Select allowClear aria-label="Rubrique" placeholder="Toutes les rubriques" style={{ width: 190 }} value={filters.rubric} onChange={(rubric) => set({ rubric })} options={Object.entries(LEAD_RUBRICS).map(([value, label]) => ({ value, label }))} />
        {withStage && <Select allowClear aria-label="Étape" placeholder="Toutes les étapes" style={{ width: 180 }} value={filters.stage} onChange={(stage) => set({ stage })} options={(stages.data ?? []).map((s) => ({ value: s.key, label: s.label }))} />}
        <Select allowClear aria-label="Responsable" placeholder="Tous les responsables" style={{ width: 200 }} value={filters.assignee} onChange={(assignee) => set({ assignee })} options={people} showSearch optionFilterProp="label" />
        {!!labels.data?.items.length && <Select allowClear aria-label="Étiquette" placeholder="Toutes les étiquettes" style={{ width: 190 }} value={filters.label} onChange={(label) => set({ label })} options={labels.data.items.map((x) => ({ value: x.id, label: x.name }))} />}
        {any && <Button type="link" onClick={() => replace({})}>Tout effacer</Button>}
      </div>
    </div>
  );
}

export const IgnoredFilters = () => <Alert type="warning" showIcon style={{ marginBottom: 12 }} title="Filtre non appliqué" description={`Rappels et priorités. ${NOT_YET}`} />;
