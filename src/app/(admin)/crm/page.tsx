'use client';

import { DndContext, PointerSensor, KeyboardSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { PageContainer } from '@ant-design/pro-components';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Badge, Button, Card, Segmented, Select, Space, Tag, Tooltip, Typography } from 'antd';
import Link from 'next/link';
import { useState } from 'react';
import { leadContact, slaState } from '@/components/crm/lead-contact';
import { StageChangeModal } from '@/components/crm/stage-change-modal';
import { useLostReasons, useStages } from '@/components/crm/use-crm';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { fmtDate, fromNow } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { LEAD_TYPES, LEAD_RUBRICS } from '@/lib/labels';
import { useDisplay } from '@/lib/display';
import { mergePipelinePages, nextPipelineOffset, PIPELINE_PAGE_SIZE, type PipelinePage } from '@/lib/pipeline';
import { useCrmStaff } from '@/lib/staff';
import type { Lead, Stage } from '@/lib/types';
import { ExampleTag } from '@/components/example-tag';

function LeadCard({ lead, assignee }: { lead: Lead; assignee: string }) {
  const { leadType } = useDisplay();
  const leadTypeLabel = (t: string) => leadType(t, LEAD_TYPES);
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: lead.id, data: { lead } });
  const c = leadContact(lead);
  const sla = slaState(lead);
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, opacity: isDragging ? 0.6 : 1, cursor: 'grab', marginBottom: 8 }}
    >
      <Card size="small" styles={{ body: { padding: 10 } }}>
        <Space orientation="vertical" size={2} style={{ width: '100%' }}>
          <Space style={{ justifyContent: 'space-between', width: '100%' }}>
            {/* Clic et clavier isolés du bloc déplaçable : Entrée ouvre la fiche au lieu de lancer un déplacement (A10-8) */}
            <Link href={`/crm/${lead.id}`} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
              <Typography.Text strong>{c.name}</Typography.Text>
            </Link>
            {sla === 'late' && (
              <Tooltip title="Délai de rappel dépassé">
                <Badge status="error" text="En retard" />
              </Tooltip>
            )}
          </Space>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {leadTypeLabel(lead.type)} · {lead.city ?? '—'}
          </Typography.Text>
          <Space size={4} wrap>
            <Tag>{LEAD_RUBRICS[lead.rubric] ?? lead.rubric}</Tag>
            {c.guest && <Tag color="gold">Sans compte</Tag>}
            <ExampleTag row={lead} />
          </Space>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {lead.reference} · {fromNow(lead.createdAt)} · {assignee}
          </Typography.Text>
          {lead.recontactAt && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Relance le {fmtDate(lead.recontactAt)}
            </Typography.Text>
          )}
        </Space>
      </Card>
    </div>
  );
}

function Column({ stage, leads, assigneeName }: { stage: Stage; leads: Lead[]; assigneeName: (id: string | null) => string }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.key, data: { stage } });
  return (
    <section ref={setNodeRef} className={`kanban-col${isOver ? ' over' : ''}`} aria-label={`Étape ${stage.label}`}>
      <Space style={{ justifyContent: 'space-between', width: '100%', padding: '4px 4px 8px' }}>
        <Typography.Text strong>{stage.label}</Typography.Text>
        <Tag>{leads.length}</Tag>
      </Space>
      {leads.map((l) => (
        <LeadCard key={l.id} lead={l} assignee={assigneeName(l.assigneeId)} />
      ))}
    </section>
  );
}

/** Pipeline du CRM : une colonne par étape active, glisser une demande pour changer son étape. */
export default function Pipeline() {
  const [rubric, setRubric] = useState<string | undefined>();
  const [scope, setScope] = useState<'all' | 'me' | 'none'>('all');
  const stages = useStages();
  const lostReasons = useLostReasons();
  const staff = useCrmStaff();
  // Pages de 100 demandes chargées à la demande (« Charger plus ») ; le rafraîchissement périodique relit les pages déjà chargées
  const pages = useInfiniteQuery({
    queryKey: ['leads', 'pipeline', rubric, scope],
    refetchInterval: 30_000,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api<PipelinePage<Lead>>('/api/admin/crm/leads', { query: { rubric, assignee: scope === 'all' ? undefined : scope, limit: PIPELINE_PAGE_SIZE, offset: pageParam } }),
    getNextPageParam: (last, all) => nextPipelineOffset(last, all),
  });
  const leads = mergePipelinePages(pages.data?.pages);
  const [pending, setPending] = useState<{ lead: Lead; stage: Stage } | null>(null);
  const move = useAction((v: { id: string; stage: string; lostReason?: string; note?: string }) => api(`/api/admin/crm/leads/${v.id}/stage`, { body: { stage: v.stage, lostReason: v.lostReason, note: v.note } }), {
    success: 'Étape mise à jour',
    invalidate: [['leads'], ['overview']],
    onSuccess: () => setPending(null),
  });
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));

  const onDragEnd = (e: DragEndEvent) => {
    const lead = e.active.data.current?.lead as Lead | undefined;
    const stage = e.over?.data.current?.stage as Stage | undefined;
    if (!lead || !stage || stage.key === lead.stage) return;
    if (stage.kind === 'lost') setPending({ lead, stage });
    else move.mutate({ id: lead.id, stage: stage.key });
  };

  const cols = (stages.data ?? []).filter((s) => s.active).sort((a, b) => a.position - b.position);
  return (
    <PageContainer
      title="Pipeline"
      extra={[
        <Segmented
          key="scope"
          value={scope}
          onChange={(v) => setScope(v as typeof scope)}
          options={[
            { value: 'all', label: 'Toutes' },
            { value: 'me', label: 'Les miennes' },
            { value: 'none', label: 'Non attribuées' },
          ]}
        />,
        <Select key="rubric" allowClear placeholder="Toutes les rubriques" style={{ width: 200 }} value={rubric} onChange={setRubric} options={Object.entries(LEAD_RUBRICS).map(([value, label]) => ({ value, label }))} />,
      ]}
    >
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
            <Typography.Text type="secondary">Ou filtrez par rubrique, ou utilisez la liste.</Typography.Text>
          </Space>
        )}
      </QueryState>
      <StageChangeModal
        open={!!pending}
        stage={pending?.stage ?? null}
        lostReasons={lostReasons.data ?? []}
        pending={move.isPending}
        onCancel={() => setPending(null)}
        onConfirm={(v) => pending && move.mutate({ id: pending.lead.id, stage: pending.stage.key, ...v })}
      />
    </PageContainer>
  );
}
