'use client';

import { CrmLabelSelect } from '@/components/tags/crm-label-select';
import { ProDescriptions } from '@ant-design/pro-components';
import { PageContainer } from '@/components/page-container';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Col, Form, Input, Popconfirm, Row, Space, Tag, Timeline, Typography } from 'antd';
import { Select } from '@/components/select';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { LeadConsents, PartnerField, useTransmission } from '@/components/crm/consents';
import { FirstResponseTag } from '@/components/crm/first-response';
import { leadContact, slaState } from '@/components/crm/lead-contact';
import { StageChangeModal } from '@/components/crm/stage-change-modal';
import { useLostReasons, useStageChange, useStages } from '@/components/crm/use-crm';
import { FinanceDocuments } from '@/components/documents-list';
import { QueryState } from '@/components/query-state';
import { api, ApiError } from '@/lib/api';
import { env } from '@/lib/env';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { ACTIVITY_TYPES, EVENT_TYPES, LEAD_TYPES, LEAD_RUBRICS } from '@/lib/labels';
import { useDisplay } from '@/lib/display';
import { useCan } from '@/lib/session';
import { useCrmStaff } from '@/lib/staff';
import type { LeadDetail, Stage } from '@/lib/types';
import { KeepDraft } from '@/components/keep-draft';
import { removeDraft } from '@/lib/form-drafts';

const FORWARDED = 'transferred_to_partner';
/** Ce que dit une note automatique sur les accords du client. */
const CONSENT_NOTES: Record<string, string> = { consent_requested: 'Accord demandé', consent_granted: 'Accord donné', consent_withdrawn: 'Accord retiré' };

export default function LeadPage() {
  const qc = useQueryClient();
  // Une demande confiée s'ouvre aussi sans droit commercial : attribution, facturation et crédits restent réservés (API)
  const can = useCan();
  const manages = can('can_manage_leads');
  const { id } = useParams<{ id: string }>();
  const show = useDisplay();
  const staff = useCrmStaff();
  const stages = useStages();
  const lostReasons = useLostReasons();
  const q = useQuery({ queryKey: ['leads', id], queryFn: () => api<LeadDetail>(`/api/admin/crm/leads/${id}`) });
  const [target, setTarget] = useState<{ stage: Stage; seen: string } | null>(null);
  const [form] = Form.useForm();
  const inv = [['leads'], ['overview']];
  const changeStage = useStageChange(() => setTarget(null));
  const addActivity = useAction((v: { type: string; body: string; partnerId?: string }) => api(`/api/admin/crm/leads/${id}/activities`, { body: v }), { success: 'Ajouté à l’historique', invalidate: inv, onSuccess: () => { form.resetFields(['body', 'partnerId']); removeDraft('activite'); }, onError: (e) => { if (e instanceof ApiError && ['NO_PARTNER_CONSENT', 'PARTNER_REQUIRED'].includes(e.code)) void qc.invalidateQueries({ queryKey: ['leads', id] }); } });
  const forwarding = Form.useWatch('type', form) === FORWARDED;
  const t = useTransmission(id, forwarding);
  const assign = useAction((assigneeId: string | null) => api(`/api/admin/crm/leads/${id}/assign`, { body: { assigneeId } }), { success: 'Responsable mis à jour', invalidate: inv });
  const invoiced = useAction(() => api(`/api/admin/crm/leads/${id}/invoiced`, { method: 'POST' }), { success: 'Marquée comme facturée', invalidate: inv });

  const l = q.data;
  const c = l ? leadContact(l) : null;
  const sla = l ? slaState(l) : 'ok';
  const listingSlug = typeof l?.data?.listingSlug === 'string' ? l.data.listingSlug : null;
  return (
    <PageContainer title={l ? `Demande ${l.reference}` : 'Demande'} onBack={() => history.back()}>
      <QueryState isPending={q.isPending} error={q.error}>
        {l && c && (
          <Row gutter={[16, 16]}>
            <Col xs={24} lg={15}>
              {sla === 'late' && <Alert type="error" showIcon style={{ marginBottom: 16 }} title={`Rappel attendu avant ${fmtDateTime(l.slaDueAt)} : délai dépassé`} />}
              <Card title="Demandeur" extra={c.guest ? <Tag color="gold">Sans compte</Tag> : <Tag color="blue">Inscrit</Tag>}>
                <ProDescriptions column={{ xs: 1, md: 2 }} dataSource={c} columns={[
                  { title: 'Nom', dataIndex: 'name' },
                  { title: 'Téléphone', dataIndex: 'phone', render: (_, r) => (r.phone ? <a href={`tel:${r.phone}`}>{r.phone}</a> : '—') },
                  { title: 'Email', dataIndex: 'email', render: (_, r) => (r.email ? <a href={`mailto:${r.email}`}>{r.email}</a> : '—') },
                  // API d'avant : un seul accord, pour tous les partenaires
                  ...(l.consents ? [] : [{ title: 'Consentement partenaires', dataIndex: 'x', render: () => (l.partnerConsentAt ? `Oui (${fmtDateTime(l.partnerConsentAt)})` : 'Non') }]),
                ]} />
                {l.message && (
                  <>
                    <Typography.Title level={5}>Message</Typography.Title>
                    <Typography.Paragraph style={{ whiteSpace: 'pre-line' }}>{l.message}</Typography.Paragraph>
                  </>
                )}
              </Card>
              <Card title="Accords du client" style={{ marginTop: 16 }}>
                <LeadConsents lead={l} />
              </Card>
              <Card title="Détails" style={{ marginTop: 16 }}>
                <ProDescriptions column={{ xs: 1, md: 2 }} dataSource={l} columns={[
                  { title: 'Rubrique', dataIndex: 'rubric', render: () => LEAD_RUBRICS[l.rubric] ?? l.rubric },
                  { title: 'Type', dataIndex: 'type', render: () => show.leadType(l.type, LEAD_TYPES) },
                  { title: 'Ville', dataIndex: 'city' },
                  { title: 'Créée le', dataIndex: 'createdAt', render: () => fmtDateTime(l.createdAt) },
                  { title: 'Premier contact', dataIndex: 'firstContactAt', render: () => fmtDateTime(l.firstContactAt) },
                  { title: 'Source', dataIndex: 'source', render: () => [l.source?.utmSource, l.source?.utmMedium, l.source?.utmCampaign].filter(Boolean).join(' / ') || 'Accès direct' },
                  ...Object.entries(l.data ?? {})
                    .filter(([k]) => !['listingSlug', 'ownerId', ...(l.data.organizationName ? ['organizationId'] : [])].includes(k))
                    .map(([k, v]) => ({ title: show.dataLabel(k), dataIndex: `data_${k}`, render: () => show.value(k, v) })),
                ]} />
                {listingSlug && (
                  <a href={`${env.NEXT_PUBLIC_SITE_URL}/${l.rubric}/annonce/${listingSlug}`} target="_blank" rel="noreferrer">
                    Voir l’annonce sur le site
                  </a>
                )}
              </Card>
              {l.rubric === 'finance' && (
                <Card title="Pièces du dossier" style={{ marginTop: 16 }}>
                  <FinanceDocuments leadId={l.id} />
                </Card>
              )}
              <Card title="Historique" style={{ marginTop: 16 }}>
                <Form form={form} layout="vertical" initialValues={{ type: 'call' }} onFinish={(v) => addActivity.mutate({ type: v.type, body: v.body.trim(), ...(v.type === FORWARDED && v.partnerId ? { partnerId: v.partnerId } : {}) })}>
                  <KeepDraft id="activite" label="Compte rendu d’une demande" />
                  {forwarding && <PartnerField t={t} />}
                  <Space.Compact style={{ width: '100%' }}>
                    <Form.Item name="type" noStyle>
                      <Select style={{ width: 200 }} options={Object.entries(ACTIVITY_TYPES).map(([value, label]) => ({ value, label }))} />
                    </Form.Item>
                    <Form.Item name="body" noStyle rules={[{ required: true, message: 'Écrivez un compte rendu.' }]}>
                      <Input placeholder="Compte rendu de l’échange, prochaine étape…" maxLength={5000} />
                    </Form.Item>
                    <Button type="primary" htmlType="submit" loading={addActivity.isPending} disabled={forwarding && (t.loading || !!t.error || (t.named && !t.accepted.length))}>
                      Ajouter
                    </Button>
                  </Space.Compact>
                </Form>
                <Timeline
                  style={{ marginTop: 24 }}
                  items={[...l.events].reverse().map((e) => ({
                    color: e.type === 'sla_escalated' ? 'red' : e.type === 'stage_changed' || e.type === 'recontact_due' ? 'blue' : 'gray',
                    content: (
                      <>
                        <Typography.Text strong>{CONSENT_NOTES[String(e.meta?.kind)] ?? EVENT_TYPES[e.type] ?? e.type}{typeof e.meta?.partnerName === 'string' ? ` : ${e.meta.partnerName}` : ''}</Typography.Text>{' '}
                        <Typography.Text type="secondary">
                          · {fmtDateTime(e.createdAt)} · {e.actorId ? staff.name(e.actorId) : 'Automatique'}
                        </Typography.Text>
                        {e.body && <div style={{ whiteSpace: 'pre-line' }}>{e.body}</div>}
                        {e.meta && typeof e.meta === 'object' && 'to' in e.meta && <div style={{ color: '#64748b' }}>→ {String((e.meta as { to: unknown }).to)}</div>}
                      </>
                    ),
                  }))}
                />
              </Card>
            </Col>
            <Col xs={24} lg={9}>
              <Card title="Suivi">
                <Space orientation="vertical" style={{ width: '100%' }} size="middle">
                  <div>
                    <Typography.Text type="secondary">Étiquettes</Typography.Text>
                    <CrmLabelSelect target="leads" id={l.id} value={l.labels ?? []} invalidate={[['leads', id]]} />
                  </div>
                  <div>
                    <Typography.Text type="secondary">Étape</Typography.Text>
                    {stages.isError ? (
                      <div>
                        <Tag color="blue">{l.stageLabel}</Tag>
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>Liste des étapes réservée aux responsables : demandez-leur de faire avancer cette demande.</Typography.Text>
                      </div>
                    ) : (
                    <Select
                      style={{ width: '100%' }}
                      aria-label="Étape" value={l.stage}
                      loading={changeStage.isPending}
                      options={(stages.data ?? []).filter((s) => s.active).sort((a, b) => a.position - b.position).map((s) => ({ value: s.key, label: s.label }))}
                      onChange={(key) => {
                        const s = stages.data?.find((x) => x.key === key);
                        if (s) setTarget({ stage: s, seen: l.stage });
                      }}
                    />
                    )}
                  </div>
                  {l.stageKind === 'lost' && l.recontactAt && (
                    <div data-testid="lead-recontact">
                      <Typography.Text type="secondary">Relance programmée</Typography.Text>
                      <div>
                        <Tag color="processing">Le {fmtDate(l.recontactAt)}</Tag>
                      </div>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        À cette date, la demande revient à l’étape « Contacté » et son responsable est prévenu.
                      </Typography.Text>
                    </div>
                  )}
                  <div>
                    <Typography.Text type="secondary">Responsable</Typography.Text>
                    <Select
                      style={{ width: '100%' }}
                      allowClear
                      aria-label="Responsable" placeholder="Non attribuée"
                      value={l.assigneeId ?? undefined}
                      loading={assign.isPending}
                      disabled={staff.isError}
                      options={staff.options}
                      onChange={(v) => assign.mutate(v ?? null)}
                    />
                    {staff.isError && <Typography.Text type="secondary" style={{ fontSize: 12 }}>Attribution réservée aux responsables.</Typography.Text>}
                  </div>
                  <div>
                    <Typography.Text type="secondary">Délai de rappel</Typography.Text>
                    <div>{sla === 'done' ? <Tag color="success">Contacté</Tag> : <Tag color={sla === 'late' ? 'error' : 'processing'}>Avant {fmtDateTime(l.slaDueAt)}</Tag>}</div>
                  </div>
                  {l.firstResponseMinutes !== undefined && (
                    <div data-testid="lead-first-response">
                      <Typography.Text type="secondary">Première réponse</Typography.Text>
                      <div>
                        <FirstResponseTag lead={l} />
                        {l.firstResponseAt && <Typography.Text type="secondary">le {fmtDateTime(l.firstResponseAt)}</Typography.Text>}
                      </div>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        En heures ouvrées : premier appel, e-mail ou WhatsApp enregistré dans l’historique (les notes et transmissions ne comptent pas).
                      </Typography.Text>
                    </div>
                  )}
                  {manages && <div>
                    <Typography.Text type="secondary">Facturation partenaire</Typography.Text>
                    <div>
                      {l.invoicedAt ? (
                        <Tag color="success">Facturée le {fmtDateTime(l.invoicedAt)}</Tag>
                      ) : (
                        <Popconfirm title="Marquer cette demande comme facturée ?" okText="Oui" cancelText="Non" onConfirm={() => invoiced.mutate(undefined)}>
                          <Button size="small" loading={invoiced.isPending}>
                            Marquer facturée
                          </Button>
                        </Popconfirm>
                      )}
                    </div>
                  </div>}
                  {manages && l.type === 'demande_credits' && l.requester?.id && (
                    <Link href={`/credits?user=${l.requester.id}&nom=${encodeURIComponent(c.name)}&email=${encodeURIComponent(c.email ?? '')}`}>
                      <Button type="primary" block>
                        Attribuer des crédits
                      </Button>
                    </Link>
                  )}
                  {can('can_manage_content') && l.type === 'cession_cabinet' && l.requester?.id && (
                    <Link href={`/transfer?demande=${l.id}`}>
                      <Button block>Créer l’annonce de cession</Button>
                    </Link>
                  )}
                  {manages && <Link href="/crm">← Retour au pipeline</Link>}
                </Space>
              </Card>
            </Col>
          </Row>
        )}
      </QueryState>
      <StageChangeModal
        open={!!target}
        leadId={id}
        stage={target?.stage ?? null}
        lostReasons={lostReasons.data ?? []}
        pending={changeStage.isPending}
        onCancel={() => setTarget(null)}
        onConfirm={(v) => target && changeStage.mutate({ id, stage: target.stage.key, seenStage: target.seen, ...v })}
      />
    </PageContainer>
  );
}
