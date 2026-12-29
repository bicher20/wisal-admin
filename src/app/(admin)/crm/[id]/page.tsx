'use client';

import { MailOutlined, PhoneOutlined, WhatsAppOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Col, Popconfirm, Row, Space, Tag, Typography } from 'antd';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { CabinetProjectCard } from '@/components/crm/cabinet-project';
import { CloseModal } from '@/components/crm/close-modal';
import { LeadConsents } from '@/components/crm/consents';
import { FirstResponseTag } from '@/components/crm/first-response';
import { FollowUp, PriorityButton } from '@/components/crm/follow-up';
import { ActivityForm, History } from '@/components/crm/history';
import { LeadJourney, PromisedCallback, WhoAndWhat } from '@/components/crm/journey';
import { deadline, leadContact, slaState, whatsappNumber } from '@/components/crm/lead-contact';
import { needSentence, nextAction, type Place } from '@/components/crm/next-action';
import { CLOSED, forwardsFromLead, PROJECT_STATUS, projectIdOf, useProject } from '@/components/crm/project';
import { ProjectDocuments, ProjectForwards, ProjectWork } from '@/components/crm/project-work';
import { contactNotice, StageChangeModal } from '@/components/crm/stage-change-modal';
import { useLostReasons, useStageChange, useStages } from '@/components/crm/use-crm';
import { FinanceDocuments } from '@/components/documents-list';
import { ExampleTag } from '@/components/example-tag';
import { PageContainer } from '@/components/page-container';
import { QueryState } from '@/components/query-state';
import { Select } from '@/components/select';
import { CrmLabelSelect } from '@/components/tags/crm-label-select';
import { api, ApiError, apiWithNewFields } from '@/lib/api';
import { useDisplay } from '@/lib/display';
import { env } from '@/lib/env';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { LEAD_RUBRICS, LEAD_TYPES } from '@/lib/labels';
import { lastList } from '@/lib/lead-filters';
import { useCan } from '@/lib/session';
import { useCrmStaff } from '@/lib/staff';
import type { LeadDetail, Stage } from '@/lib/types';

/** Données qui ne disent rien à l'équipe : identifiants techniques, ou montrées ailleurs dans la fiche. */
const HIDDEN = ['listingSlug', 'listingId', 'ownerId', 'details', 'wishedProfileIds'];
/** Chaque réponse du client sur sa ligne : celles du projet (`details`) comprises. */
function answers(l: LeadDetail): [string, unknown][] {
  const data = l.data ?? {};
  const details = data.details;
  const nested = details && typeof details === 'object' && !Array.isArray(details) ? (details as Record<string, unknown>) : {};
  return Object.entries({ ...data, ...nested, ...(typeof details === 'string' ? { details } : {}) }).filter(([k, v]) => (!HIDDEN.includes(k) || (k === 'details' && typeof v === 'string')) && !(k === 'organizationId' && data.organizationName) && v !== null && v !== '');
}

/** Ligne de repère : un libellé discret, sa valeur dessous. */
const Fact = ({ label, children, testId }: { label: string; children: React.ReactNode; testId?: string }) => (
  <div data-testid={testId}>
    <Typography.Text type="secondary" style={{ display: 'block', fontSize: 14, marginBottom: 2 }}>{label}</Typography.Text>
    {children}
  </div>
);

/** Fiche d'une demande : tout son traitement, du premier appel à la clôture, sur un seul écran. */
export default function LeadPage() {
  // Une demande confiée s'ouvre aussi sans droit commercial : attribution, facturation et crédits restent réservés (API)
  const can = useCan();
  const manages = can('can_manage_leads');
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const show = useDisplay();
  const staff = useCrmStaff();
  const stages = useStages();
  const lostReasons = useLostReasons();
  const q = useQuery({ queryKey: ['leads', id], queryFn: () => api<LeadDetail>(`/api/admin/crm/leads/${id}`) });
  const [target, setTarget] = useState<{ stage: Stage; seen: string } | null>(null);
  const [closing, setClosing] = useState(false);
  const inv = [['leads'], ['overview']];
  const changeStage = useStageChange(() => setTarget(null));
  // `seenAssigneeId` : responsable affiché ; si un collègue vient de prendre la demande, l'API refuse et la fiche relue le montre
  const assign = useAction((assigneeId: string | null) => apiWithNewFields(`/api/admin/crm/leads/${id}/assign`, { body: { assigneeId, seenAssigneeId: q.data?.assigneeId ?? null } }, ['seenAssigneeId']), {
    success: 'Responsable mis à jour',
    invalidate: inv,
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'ASSIGNEE_CHANGED') void qc.invalidateQueries({ queryKey: ['leads'] });
    },
  });
  const invoiced = useAction(() => api(`/api/admin/crm/leads/${id}/invoiced`, { method: 'POST' }), { success: 'Marquée comme facturée', invalidate: inv });

  const reopen = useAction(() => api(`/api/admin/crm/leads/${id}/project-reopen`, { method: 'POST' }), { success: 'Demande rouverte pour le client', invalidate: [...inv, ['db-project']] });

  const l = q.data;
  const projectId = l ? projectIdOf(l) : null;
  const project = useProject(projectId, manages);
  const p = project.data;
  const c = l ? leadContact(l) : null;
  const sla = l ? slaState(l) : 'ok';
  const due = l ? deadline(l) : null;
  const next = l ? nextAction(l, p) : null;
  const wa = whatsappNumber(c?.phone);
  const listingSlug = typeof l?.data?.listingSlug === 'string' ? l.data.listingSlug : null;
  const projectStatus = p?.status ?? l?.projectRequest?.status;
  // Une API d'avant ne clôt pas l'un avec l'autre : l'écart se voit au lieu de laisser croire que tout est clos
  const apart = !!l && !!projectStatus && CLOSED.includes(projectStatus) !== !!l.closedAt;
  const go = (place: Place) => {
    const el = document.getElementById(place);
    el?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    el?.focus({ preventScroll: true });
  };
  const back = lastList();
  return (
    <PageContainer title={c ? c.name : 'Demande'} onBack={() => history.back()}>
      <QueryState isPending={q.isPending} error={q.error}>
        {l && c && next && (
          <>
            <Card style={{ marginBottom: 16 }} data-testid="fiche-entete">
              <div className="crm-head">
                <div className="crm-head-who">
                  <Space wrap size={6}>
                    <Typography.Text copyable={{ text: l.reference }}>{l.reference}</Typography.Text>
                    <Tag color={l.stageKind === 'won' ? 'success' : l.stageKind === 'lost' ? 'default' : 'blue'}>{l.stageLabel}</Tag>
                    {c.guest ? <Tag color="gold">Sans connexion</Tag> : <Tag color="blue">Inscrit</Tag>}
                    <ExampleTag row={l} />
                  </Space>
                  <Typography.Paragraph className="crm-need">{needSentence(l, show.leadType(l.type, LEAD_TYPES), show.value)}</Typography.Paragraph>
                  <Space wrap size={8}>
                    {c.phone && <Button icon={<PhoneOutlined />} href={`tel:${c.phone.replace(/[^\d+]/g, '')}`} aria-label={`Appeler le ${c.phone}`}>{c.phone}</Button>}
                    {wa && <Button icon={<WhatsAppOutlined />} href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">WhatsApp</Button>}
                    {c.email && <Button icon={<MailOutlined />} href={`mailto:${c.email}`} aria-label={`Écrire à ${c.email}`} style={{ maxWidth: '100%' }}><span className="crm-ellipsis">{c.email}</span></Button>}
                    {!c.phone && !c.email && <Typography.Text type="secondary">Aucune coordonnée.</Typography.Text>}
                  </Space>
                  {c.account && (
                    <Alert
                      style={{ marginTop: 16 }}
                      type="info"
                      showIcon
                      data-testid="compte-existant"
                      title={`Cette adresse est celle du compte de ${c.account.name}`}
                      description="Les coordonnées affichées sont celles saisies dans le formulaire, sans connexion. Rien ne prouve que le titulaire du compte a fait cette demande ou donné un accord : vérifiez avec la personne."
                    />
                  )}
                </div>
                <div className="crm-head-next" data-testid="prochaine-action">
                  <Typography.Text type="secondary">Prochaine action</Typography.Text>
                  <Typography.Title level={2} className="crm-next">{next.title}</Typography.Title>
                  {next.why && <Typography.Paragraph style={{ marginBottom: 8, whiteSpace: 'pre-line' }}>{next.why}</Typography.Paragraph>}
                  <Space wrap size={6}>
                    <PromisedCallback lead={l} />
                    {/* Première réponse : la date promise au client passe avant le délai d'alerte interne, gardé dans « Repères » */}
                    {due && !(due.kind === 'firstContact' && l.journey?.callbackBy) && <Tag color={due.late ? 'error' : 'processing'}>{due.text}</Tag>}
                  </Space>
                  {next.go && (
                    <div style={{ marginTop: 12 }}>
                      <Button type="primary" onClick={() => go(next.go!.place)}>{next.go.label}</Button>
                    </div>
                  )}
                </div>
              </div>
              <WhoAndWhat lead={l} forwards={p?.forwards ?? forwardsFromLead(l)} staffName={staff.name} />
              <LeadJourney lead={l} />
            </Card>
            <Row gutter={[16, 16]}>
              <Col xs={24} lg={15}>
                <Space orientation="vertical" size={16} style={{ width: '100%' }}>
                  {l.clientRequestClosed && (
                    <Alert
                      type="warning"
                      showIcon
                      title="Pour le client, sa demande est toujours close"
                      description="Reprenez contact avec lui d’abord. S’il veut continuer, rouvrez sa demande : il sera prévenu, ainsi que les professionnels. Les accords d’avant la clôture expirent, sauf celui du professionnel retenu."
                      action={manages && (
                        <Space orientation="vertical" size={6}>
                          <Popconfirm title="Rouvrir la demande du client ?" description="Le client et les professionnels seront prévenus." okText="Rouvrir" cancelText="Annuler" onConfirm={() => reopen.mutate(undefined)}>
                            <Button size="small" loading={reopen.isPending}>Rouvrir la demande</Button>
                          </Popconfirm>
                          {!stages.isError && <Button size="small" onClick={() => setClosing(true)}>Clore à nouveau</Button>}
                        </Space>
                      )}
                    />
                  )}
                  {apart && !l.clientRequestClosed && (
                    <Alert
                      type="warning"
                      showIcon
                      title={l.closedAt ? 'Demande close dans le CRM, projet encore ouvert' : 'Projet clos, demande encore ouverte dans le CRM'}
                      description={l.closedAt ? 'Le client et les professionnels attendent peut-être encore : clôturez aussi le projet.' : 'Clôturez aussi la demande, avec le même résultat que le projet.'}
                      action={l.closedAt ? manages && <Button size="small" onClick={() => setClosing(true)}>Clore le projet</Button> : !stages.isError && <Button size="small" onClick={() => setClosing(true)}>Clore dans le CRM</Button>}
                    />
                  )}
                  <Card title="Besoin">
                    {l.message && <Typography.Paragraph style={{ whiteSpace: 'pre-line' }}>{l.message}</Typography.Paragraph>}
                    <div className="crm-facts">
                      <Fact label="Rubrique">{LEAD_RUBRICS[l.rubric] ?? l.rubric}</Fact>
                      {l.city && <Fact label="Ville">{l.city}</Fact>}
                      {answers(l).map(([k, v]) => <Fact key={k} label={show.dataLabel(k)}><span>{show.value(k, v)}</span></Fact>)}
                    </div>
                    {listingSlug && (
                      <a href={`${env.NEXT_PUBLIC_SITE_URL}/${l.rubric}/annonce/${listingSlug}`} target="_blank" rel="noreferrer">
                        Voir l’annonce sur le site
                      </a>
                    )}
                    {p && (
                      <div style={{ marginTop: 16 }}>
                        <Fact label="Pièces du client"><ProjectDocuments documents={p.documents} /></Fact>
                      </div>
                    )}
                    {l.rubric === 'finance' && (
                      <div style={{ marginTop: 16 }}>
                        <Fact label="Pièces du dossier"><FinanceDocuments leadId={l.id} /></Fact>
                      </div>
                    )}
                  </Card>
                  {projectId && (
                    <Card id="traitement" tabIndex={-1} title="Professionnels et devis" extra={!l.journey && projectStatus && <Tag color={PROJECT_STATUS[projectStatus]?.color}>{show.projectStatus(projectStatus)}</Tag>}>
                      {manages ? (
                        <QueryState isPending={project.isPending} error={project.error}>{p && <ProjectWork project={p} lead={l} clientName={c.name} onClose={() => setClosing(true)} />}</QueryState>
                      ) : (
                        <Space orientation="vertical">
                          <ProjectForwards forwards={forwardsFromLead(l)} lead={l} isPicked={(f) => !!f.chosen} />
                          <Typography.Text type="secondary">Choisir et solliciter des professionnels est réservé aux responsables du CRM.</Typography.Text>
                        </Space>
                      )}
                    </Card>
                  )}
                  <Card id="echange" tabIndex={-1} title="Noter un échange">
                    <ActivityForm lead={l} />
                  </Card>
                  <Card id="accords" tabIndex={-1} title="Accords du client et envois">
                    {/* API d'avant : un seul accord, pour tous les partenaires */}
                    {!l.consents && (
                      <Fact label="Consentement partenaires">
                        <Typography.Paragraph>{l.partnerConsentAt ? `Oui (${fmtDateTime(l.partnerConsentAt)})` : 'Non'}</Typography.Paragraph>
                      </Fact>
                    )}
                    <LeadConsents lead={l} />
                  </Card>
                </Space>
              </Col>
              <Col xs={24} lg={9}>
                <Space orientation="vertical" size={16} style={{ width: '100%' }}>
                  <Card id="suivi" tabIndex={-1} title="Suivi" extra={<PriorityButton lead={l} />}>
                    <Space orientation="vertical" style={{ width: '100%' }} size="middle">
                      <Fact label="Étape">
                        {stages.isError ? (
                          <>
                            <Tag color="blue">{l.stageLabel}</Tag>
                            <Typography.Text type="secondary" style={{ fontSize: 14 }}>Liste des étapes réservée aux responsables : demandez-leur de faire avancer cette demande.</Typography.Text>
                          </>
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
                      </Fact>
                      <Fact label="Responsable">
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
                        {staff.isError && <Typography.Text type="secondary" style={{ fontSize: 14 }}>Attribution réservée aux responsables.</Typography.Text>}
                      </Fact>
                      {l.stageKind === 'lost' && l.recontactAt ? (
                        <Fact label="Relance programmée" testId="lead-recontact">
                          <Tag color="processing">Le {fmtDate(l.recontactAt)}</Tag>
                          <Typography.Text type="secondary" style={{ display: 'block', fontSize: 14 }}>
                            À cette date, la demande revient à l’étape « Contacté » et son responsable est prévenu.
                          </Typography.Text>
                        </Fact>
                      ) : (
                        l.followUpAt !== undefined && <Fact label="Rappel"><FollowUp lead={l} /></Fact>
                      )}
                      <Fact label="Étiquettes">
                        <CrmLabelSelect target="leads" id={l.id} value={l.labels ?? []} invalidate={[['leads', id]]} />
                      </Fact>
                      {!l.closedAt && !stages.isError && <Button block onClick={() => setClosing(true)}>Clore la demande</Button>}
                      {manages && l.type === 'demande_credits' && l.requester?.id && (
                        <Link href={`/credits?user=${l.requester.id}`}>
                          <Button block>Attribuer des crédits</Button>
                        </Link>
                      )}
                      {can('can_manage_content') && l.type === 'cession_cabinet' && l.requester?.id && (
                        <Link href={`/transfer?demande=${l.id}`}>
                          <Button block>Créer l’annonce de cession</Button>
                        </Link>
                      )}
                    </Space>
                  </Card>
                  {l.cabinetProject && (
                    <Card title="Projet de cabinet du client">
                      <CabinetProjectCard project={l.cabinetProject} />
                    </Card>
                  )}
                  <Card title="Repères">
                    <Space orientation="vertical" style={{ width: '100%' }} size="middle">
                      <Fact label="Reçue le">{fmtDateTime(l.createdAt)}</Fact>
                      <Fact label="Premier contact (alerte interne)">{sla === 'done' && l.firstContactAt ? fmtDateTime(l.firstContactAt) : sla === 'done' ? 'Aucun avant la clôture' : <Tag color={sla === 'late' ? 'error' : 'processing'}>Attendu avant le {fmtDateTime(l.slaDueAt)}</Tag>}</Fact>
                      {l.firstResponseMinutes !== undefined && (
                        <Fact label="Première réponse" testId="lead-first-response">
                          <FirstResponseTag lead={l} />
                          {l.firstResponseAt && <Typography.Text type="secondary">le {fmtDateTime(l.firstResponseAt)}</Typography.Text>}
                          <Typography.Text type="secondary" style={{ display: 'block', fontSize: 14 }}>
                            En heures ouvrées : premier appel, e-mail ou WhatsApp enregistré dans l’historique (les notes et transmissions ne comptent pas).
                          </Typography.Text>
                        </Fact>
                      )}
                      <Fact label="Source">{[l.source?.utmSource, l.source?.utmMedium, l.source?.utmCampaign].filter(Boolean).join(' / ') || 'Accès direct'}</Fact>
                      {manages && (
                        <Fact label="Facturation partenaire">
                          {l.invoicedAt ? (
                            <Tag color="success">Facturée le {fmtDateTime(l.invoicedAt)}</Tag>
                          ) : (
                            <Popconfirm title="Marquer cette demande comme facturée ?" okText="Oui" cancelText="Non" onConfirm={() => invoiced.mutate(undefined)}>
                              <Button size="small" loading={invoiced.isPending}>
                                Marquer facturée
                              </Button>
                            </Popconfirm>
                          )}
                        </Fact>
                      )}
                    </Space>
                  </Card>
                  <Card title="Historique">
                    <History lead={l} stages={stages.data ?? []} lostReasons={lostReasons.data ?? []} staffName={staff.name} />
                  </Card>
                  {manages && <Link href={back}>{back.startsWith('/crm/liste') ? '← Retour à la liste' : '← Retour au pipeline'}</Link>}
                </Space>
              </Col>
            </Row>
            <CloseModal open={closing} lead={l} projectId={manages && !(projectStatus && CLOSED.includes(projectStatus)) ? projectId : null} stages={stages.data ?? []} lostReasons={lostReasons.data ?? []} onDone={() => setClosing(false)} />
          </>
        )}
      </QueryState>
      <StageChangeModal
        open={!!target}
        leadId={id}
        stage={target?.stage ?? null}
        lostReasons={lostReasons.data ?? []}
        pending={changeStage.isPending}
        notice={target && target.stage.kind !== 'open' && l?.projectRequest && !CLOSED.includes(l.projectRequest.status) ? 'Le projet d’aménagement ou de travaux sera clos aussi. Le client et les professionnels sont prévenus.' : contactNotice(l, target?.stage)}
        onCancel={() => setTarget(null)}
        onConfirm={(v) => target && changeStage.mutate({ id, stage: target.stage.key, seenStage: target.seen, ...v })}
      />
    </PageContainer>
  );
}
