'use client';

import { BellOutlined, ClockCircleOutlined, FlagFilled } from '@ant-design/icons';
import { DndContext, PointerSensor, KeyboardSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { PageContainer } from '@/components/page-container';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, Space, Typography } from 'antd';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { deadline, leadContact } from '@/components/crm/lead-contact';
import { IgnoredFilters, LeadFilterBar } from '@/components/crm/lead-filter-bar';
import { closingNotice, contactNotice, StageChangeModal, TRANSFERRED } from '@/components/crm/stage-change-modal';
import { useLostReasons, useStageChange, useStages } from '@/components/crm/use-crm';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { dayjs, fmtDate, fromNow } from '@/lib/format';
import { LEAD_TYPES } from '@/lib/labels';
import { filtersIgnored, filtersToApi, filtersToQuery, useLeadFilters } from '@/lib/lead-filters';
import { useDisplay } from '@/lib/display';
import { mergePipelinePages, nextPipelineOffset, PIPELINE_PAGE_SIZE, type PipelinePage } from '@/lib/pipeline';
import { useCrmStaff } from '@/lib/staff';
import type { Lead, Stage } from '@/lib/types';
import { ExampleTag } from '@/components/example-tag';

/**
 * Ce qui presse, en une ligne discrète : le retard se compte une fois, en tête de colonne. S'il criait sur chaque carte, plus
 * aucune ne ressortirait.
 */
function CardDue({ lead }: { lead: Lead }) {
  const d = deadline(lead);
  if (!d) return lead.recontactAt ? <Typography.Text type="secondary" style={{ fontSize: 14 }}>Relance le {fmtDate(lead.recontactAt)}</Typography.Text> : null;
  // Première réponse encore dans les temps : rien à signaler
  if (d.kind === 'firstContact' && !d.late) return null;
  return (
    <span className={d.kind === 'followUp' ? 'crm-card-due' : undefined}>
      {d.kind === 'followUp' ? <BellOutlined aria-hidden /> : <ClockCircleOutlined aria-hidden />} {d.kind === 'followUp' ? d.text : `Sans réponse depuis ${dayjs(lead.createdAt).fromNow(true)}`}
    </span>
  );
}

function LeadCard({ lead, assignee }: { lead: Lead; assignee: string }) {
  const { leadType } = useDisplay();
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: lead.id, data: { lead } });
  const c = leadContact(lead);
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      className="crm-card"
      style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, opacity: isDragging ? 0.6 : 1 }}
    >
      <div className="crm-card-top">
        {/* Clic et clavier isolés du bloc déplaçable : Entrée ouvre la fiche au lieu de lancer un déplacement (A10-8) */}
        <Link href={`/crm/${lead.id}`} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <Typography.Text strong>{c.name}</Typography.Text>
        </Link>
        {!!lead.priority && (
          <span className="crm-card-flag">
            <FlagFilled aria-hidden /> Prioritaire
          </span>
        )}
      </div>
      <div>
        {leadType(lead.type, LEAD_TYPES)}
        {lead.city ? ` · ${lead.city}` : ''}
      </div>
      <CardDue lead={lead} />
      <div className="crm-card-foot">
        {lead.reference} · {fromNow(lead.createdAt)}
        <br />
        {assignee}
        {c.guest && ' · sans connexion'}
        <ExampleTag row={lead} />
      </div>
    </div>
  );
}

/** Prioritaires d'abord, puis rappels échus ; le reste garde l'ordre de l'API (les plus récentes). */
const weight = (l: Lead) => (l.priority ? 0 : 2) + (l.followUpAt && deadline(l)?.kind === 'followUp' && deadline(l)?.late ? 0 : 1);

function Column({ stage, leads, assigneeName }: { stage: Stage; leads: Lead[]; assigneeName: (id: string | null) => string }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.key, data: { stage } });
  const late = leads.filter((l) => deadline(l)?.late).length;
  return (
    <section ref={setNodeRef} className={`kanban-col${isOver ? ' over' : ''}`} aria-label={`Étape ${stage.label}`}>
      <header className="kanban-head">
        <h2>{stage.label}</h2>
        <span aria-label={`${leads.length} demande${leads.length > 1 ? 's' : ''}`}>{leads.length}</span>
        {late > 0 && <span className="kanban-late">{late} en retard</span>}
      </header>
      {[...leads].sort((a, b) => weight(a) - weight(b)).map((l) => (
        <LeadCard key={l.id} lead={l} assignee={assigneeName(l.assigneeId)} />
      ))}
      {!leads.length && <Typography.Text type="secondary" style={{ padding: '0 4px', fontSize: 13 }}>Aucune demande</Typography.Text>}
    </section>
  );
}

/** Pipeline du CRM : une colonne par étape active, glisser une demande pour changer son étape. */
function Pipeline() {
  const { filters, set, replace } = useLeadFilters();
  const stages = useStages();
  const lostReasons = useLostReasons();
  const staff = useCrmStaff();
  // Pages de 100 demandes chargées à la demande (« Charger plus ») ; le rafraîchissement périodique relit les pages déjà chargées
  const pages = useInfiniteQuery({
    queryKey: ['leads', 'pipeline', filters],
    refetchInterval: 30_000,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api<PipelinePage<Lead>>('/api/admin/crm/leads', { query: { ...filtersToApi(filters), stage: undefined, limit: PIPELINE_PAGE_SIZE, offset: pageParam } }),
    getNextPageParam: (last, all) => nextPipelineOffset(last, all),
  });
  const leads = mergePipelinePages(pages.data?.pages);
  const [pending, setPending] = useState<{ lead: Lead; stage: Stage } | null>(null);
  const move = useStageChange(() => setPending(null));
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));

  const onDragEnd = (e: DragEndEvent) => {
    const lead = e.active.data.current?.lead as Lead | undefined;
    const stage = e.over?.data.current?.stage as Stage | undefined;
    if (!lead || !stage || stage.key === lead.stage) return;
    // Une clôture se confirme toujours : une carte lâchée trop loin clorait la demande du client et le préviendrait
    if (stage.kind !== 'open' || stage.key === TRANSFERRED || contactNotice(lead, stage)) setPending({ lead, stage });
    else move.mutate({ id: lead.id, stage: stage.key, seenStage: lead.stage });
  };

  const query = filtersToQuery(filters);
  const list = `/crm/liste${query ? `?${query}` : ''}`;
  const cols = (stages.data ?? []).filter((s) => s.active).sort((a, b) => a.position - b.position);
  return (
    <PageContainer title="Pipeline" extra={<Link href={list}>Voir en liste</Link>}>
      <LeadFilterBar filters={filters} set={set} replace={replace} />
      {filtersIgnored(filters, leads.items) && <IgnoredFilters />}
      <QueryState isPending={stages.isPending || pages.isPending} error={stages.error ?? pages.error}>
        <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 8 }} data-testid="pipeline-total">
          {leads.total} demande{leads.total > 1 ? 's' : ''}
          {leads.remaining > 0 ? `, dont ${leads.items.length} affichées (les plus récentes)` : ''}
        </Typography.Text>
        <DndContext sensors={sensors} onDragEnd={onDragEnd}>
          <div className="kanban">
            {cols.map((s) => (
              <Column key={s.key} stage={s} leads={leads.items.filter((l) => l.stage === s.key)} assigneeName={staff.name} />
            ))}
          </div>
        </DndContext>
        {pages.hasNextPage && (
          <Space style={{ marginTop: 12 }}>
            <Button onClick={() => void pages.fetchNextPage()} loading={pages.isFetchingNextPage} data-testid="pipeline-load-more">
              Charger plus ({Math.min(PIPELINE_PAGE_SIZE, leads.remaining || PIPELINE_PAGE_SIZE)} suivantes)
            </Button>
            <Typography.Text type="secondary">Ou filtrez, ou utilisez la liste.</Typography.Text>
          </Space>
        )}
      </QueryState>
      <StageChangeModal
        open={!!pending}
        leadId={pending?.lead.id}
        stage={pending?.stage ?? null}
        lostReasons={lostReasons.data ?? []}
        pending={move.isPending}
        notice={closingNotice(pending?.lead, pending?.stage) ?? contactNotice(pending?.lead, pending?.stage)}
        onCancel={() => setPending(null)}
        onConfirm={(v) => pending && move.mutate({ id: pending.lead.id, stage: pending.stage.key, seenStage: pending.lead.stage, ...v })}
      />
    </PageContainer>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Pipeline />
    </Suspense>
  );
}
