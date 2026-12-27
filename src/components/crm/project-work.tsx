'use client';

import { FilePdfOutlined, PaperClipOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Form, Input, Popconfirm, Space, Table, Tag, Typography } from 'antd';
import { useState } from 'react';
import { KeepDraft, ModalForm } from '@/components/keep-draft';
import { QueryState } from '@/components/query-state';
import { Select } from '@/components/select';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useDisplay } from '@/lib/display';
import { env } from '@/lib/env';
import { removeDraft } from '@/lib/form-drafts';
import { fmtDate, fmtMad, isPast } from '@/lib/format';
import { saved, useAction } from '@/lib/hooks';
import type { LeadDetail } from '@/lib/types';
import { CLOSED, declineReason, isChosen, PROJECT_STATUS, quotesOf, type ForwardRow, type ProjectDetail } from './project';

type Candidate = { id: string; slug: string; name: string; verified: boolean; headline: string; cities: string[]; services: string[] };
const REFRESH = [['db-project'], ['leads'], ['overview']];

/** Lien signé de cinq minutes vers une pièce du client ou un devis PDF ; l'API vérifie le droit et journalise l'accès. */
function useOpenDocument() {
  const { message } = App.useApp();
  return async (id: string) => {
    try {
      const r = await api<{ url: string }>(`/api/projects/documents/${id}/link`);
      window.open(`${env.NEXT_PUBLIC_API_URL}${r.url}`, '_blank', 'noopener');
    } catch (e) {
      void message.error(errorMessage(e));
    }
  };
}

/** Pièces jointes par le client : plans, photos du local. */
export function ProjectDocuments({ documents }: { documents: ProjectDetail['documents'] }) {
  const open = useOpenDocument();
  if (!documents.length) return <Typography.Text type="secondary">Aucune pièce jointe.</Typography.Text>;
  return (
    <Space wrap size={8}>
      {documents.map((d) => (
        <Button key={d.id} icon={<PaperClipOutlined />} onClick={() => void open(d.id)} style={{ maxWidth: '100%' }}>
          <span className="crm-ellipsis">{d.filename}</span>
        </Button>
      ))}
    </Space>
  );
}

/** Choix des professionnels destinataires : fiches publiées de la rubrique, plafond de transmissions réglable (Paramètres). */
function Forward({ p, clientName }: { p: ProjectDetail; clientName: string }) {
  const [form] = Form.useForm<{ note?: string }>();
  const [q, setQ] = useState('');
  const [city, setCity] = useState(p.city);
  const already = p.forwards.length;
  const settings = useQuery({ queryKey: ['settings'], retry: false, queryFn: () => api<Record<string, unknown>>('/api/admin/settings') });
  const max = typeof settings.data?.['designbuild.maxForwards'] === 'number' ? settings.data['designbuild.maxForwards'] : 3;
  const left = Math.max(0, max - already);
  const [ids, setIds] = useState<string[]>(already ? [] : (p.wishedProfileIds ?? []));
  const cands = useQuery({ queryKey: ['db-candidates', p.rubric, city, q], queryFn: () => api<{ items: Candidate[] }>('/api/admin/designbuild/candidates', { query: { rubric: p.rubric, city, q, perPage: 48 } }) });
  const forward = useAction((note: string) => api<{ items: unknown[] }>(`/api/admin/designbuild/projects/${p.id}/forward`, { body: { profileIds: ids, ...(note ? { noteToPro: note } : {}) } }), {
    success: (r) => (r.items.length ? `Demande transmise à ${r.items.length} professionnel(s)` : 'Déjà transmise à ces professionnels'),
    invalidate: REFRESH,
    onSuccess: () => {
      removeDraft('transmission');
      form.resetFields();
      setIds([]);
    },
  });
  if (!left) return <Typography.Text type="secondary">Maximum atteint : {already} professionnel(s) sollicité(s) sur {max}.</Typography.Text>;
  return (
    <Form form={form} name="transmission" layout="vertical">
      <KeepDraft id="transmission" label="Transmission d’un projet" />
      <Typography.Paragraph type="secondary">
        {already} professionnel(s) sollicité(s) sur {max} possibles.{' '}
        {p.generalConsentAt !== undefined
          ? `Chacun reçoit la ville et le besoin. Il ne lit les coordonnées, le message et les pièces qu’avec l’accord de ${clientName} pour lui. Sinon, son accord lui est demandé à la transmission.`
          : p.partnerConsent
            ? 'Le demandeur accepte que ses coordonnées soient partagées.'
            : 'Sans consentement : les professionnels voient la demande sans les coordonnées.'}
      </Typography.Paragraph>
      <Space wrap style={{ marginBottom: 12 }}>
        <Input aria-label="Ville" placeholder="Ville" allowClear value={city} onChange={(e) => setCity(e.target.value)} style={{ width: 160 }} />
        <Input.Search aria-label="Rechercher un professionnel" placeholder="Rechercher un professionnel" allowClear onSearch={setQ} style={{ width: 280 }} />
      </Space>
      <QueryState isPending={cands.isPending} error={cands.error} rows={3}>
        <Table<Candidate>
          rowKey="id"
          size="small"
          pagination={false}
          scroll={{ y: 260 }}
          dataSource={cands.data?.items ?? []}
          locale={{ emptyText: 'Aucune fiche publiée. Effacez la ville pour élargir.' }}
          rowSelection={{ selectedRowKeys: ids, onChange: (k) => setIds((k as string[]).slice(0, left)), getCheckboxProps: (c) => ({ disabled: p.forwards.some((f) => f.profileSlug === c.slug), 'aria-label': c.name }) as object }}
          columns={[
            { title: 'Professionnel', render: (_, c) => <Space wrap size={4}>{c.name}{c.verified && <Tag color="success">Vérifié</Tag>}{(p.wishedProfileIds ?? []).includes(c.id) && <Tag color="blue">Souhaité par le client</Tag>}</Space> },
            { title: 'Villes', render: (_, c) => c.cities.slice(0, 3).join(', ') },
          ]}
        />
      </QueryState>
      <Form.Item name="note" label="Note pour les professionnels" style={{ marginTop: 16 }}>
        <Input.TextArea rows={2} maxLength={1000} showCount />
      </Form.Item>
      <Popconfirm title={`Transmettre à ${ids.length} professionnel(s) ?`} description="Ils sont prévenus tout de suite. Une transmission ne se reprend pas." okText="Transmettre" cancelText="Annuler" onConfirm={() => forward.mutate(String(form.getFieldValue('note') ?? '').trim())}>
        <Button disabled={!ids.length || ids.length > left} loading={forward.isPending}>
          Transmettre à {ids.length} professionnel(s)
        </Button>
      </Popconfirm>
      {ids.length > left && <Alert style={{ marginTop: 12 }} type="warning" showIcon title={`Trop de professionnels choisis : ${left} transmission(s) restante(s).`} />}
    </Form>
  );
}

const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`;

/** Un professionnel sollicité : ce qu'il a reçu, ce qu'il a répondu. Les devis s'alignent pour se comparer. */
function Pro({ f, chosen, best, lead }: { f: ForwardRow; chosen: boolean; best: { price: boolean; delay: boolean }; lead: LeadDetail }) {
  const open = useOpenDocument();
  const reason = f.forwardStatus === 'declined' ? declineReason(f, lead.events) : null;
  const expired = isPast(f.validUntil);
  const state = chosen ? <Tag color="success">Retenue par le client</Tag> : f.quoteId ? <Tag color="blue">Devis reçu{f.quotedAt ? ` le ${fmtDate(f.quotedAt)}` : ''}</Tag> : f.forwardStatus === 'declined' ? <Tag>Déclinée</Tag> : f.forwardStatus === 'viewed' ? <Tag color="processing">Vue, sans réponse</Tag> : <Tag color="processing">Envoyée, pas encore vue</Tag>;
  return (
    <li className={`crm-pro${chosen ? ' chosen' : ''}`} data-testid={`pro-${f.forwardId}`}>
      <Space wrap size={6}>
        <Typography.Text strong>{f.proName}</Typography.Text>
        {f.verified && <Tag color="success">Vérifié</Tag>}
        {state}
      </Space>
      {f.forwardStatus !== 'declined' && f.consentAt !== undefined && (
        <Typography.Text type="secondary">
          {f.consentAt ? `Lit le besoin, les coordonnées, le message et les pièces : accord du client le ${fmtDate(f.consentAt)}.` : 'Lit seulement la ville et le besoin. Pas d’accord en cours du client pour ses coordonnées et ses pièces.'}
        </Typography.Text>
      )}
      {f.forwardStatus === 'declined' && <Typography.Text>{reason ? `Motif : ${reason}` : 'Aucun motif donné.'}</Typography.Text>}
      {f.quoteId && (
        <>
          <dl className="crm-quote">
            <div>
              <dt>Montant</dt>
              <dd>{f.amountMad === null ? 'Non indiqué' : fmtMad(f.amountMad)}{best.price && <Tag style={{ marginInlineStart: 8 }}>Le moins cher</Tag>}</dd>
            </div>
            <div>
              <dt>Délai</dt>
              <dd>{f.delayWeeks ? plural(f.delayWeeks, 'semaine') : 'Non indiqué'}{best.delay && <Tag style={{ marginInlineStart: 8 }}>Le plus court</Tag>}</dd>
            </div>
            <div>
              <dt>Valable jusqu’au</dt>
              <dd>{f.validUntil ? fmtDate(f.validUntil) : 'Non indiqué'}{expired && <Tag color="error" style={{ marginInlineStart: 8 }}>Dépassé</Tag>}</dd>
            </div>
          </dl>
          {f.message && <Typography.Paragraph style={{ whiteSpace: 'pre-line', marginBottom: 0 }}>{f.message}</Typography.Paragraph>}
          {f.documentId ? <div><Button icon={<FilePdfOutlined />} onClick={() => void open(f.documentId!)}>Ouvrir le devis PDF</Button></div> : <Typography.Text type="secondary">Pas de PDF joint.</Typography.Text>}
        </>
      )}
    </li>
  );
}

/** Professionnels sollicités, devis alignés, proposition retenue en tête. */
export function ProjectForwards({ forwards, lead, isPicked }: { forwards: ForwardRow[]; lead: LeadDetail; isPicked: (f: ForwardRow) => boolean }) {
  if (!forwards.length) return <Typography.Text type="secondary">Aucun professionnel n’a encore reçu cette demande.</Typography.Text>;
  const quoted = forwards.filter((f) => f.quoteId);
  const only = (values: (number | null)[], v: number | null) => values.length > 1 && v !== null && v === Math.min(...(values as number[])) && values.filter((x) => x === v).length === 1;
  const prices = quoted.map((f) => f.amountMad).filter((x) => x !== null);
  const delays = quoted.map((f) => f.delayWeeks).filter((x) => x !== null);
  const rank = (f: ForwardRow) => (isPicked(f) ? 0 : f.quoteId ? 1 : f.forwardStatus === 'declined' ? 3 : 2);
  return (
    <ul className="crm-pros">
      {[...forwards].sort((a, b) => rank(a) - rank(b) || (a.amountMad ?? Infinity) - (b.amountMad ?? Infinity) || 0).map((f) => (
        <Pro key={f.forwardId} f={f} lead={lead} chosen={isPicked(f)} best={{ price: !!f.quoteId && only(prices, f.amountMad), delay: !!f.quoteId && only(delays, f.delayWeeks) }} />
      ))}
    </ul>
  );
}

/** Client sans compte : l'équipe enregistre la proposition qu'il retient, et comment il l'a dit. */
function Choice({ lead: l, quotes, chosenId }: { lead: LeadDetail; quotes: ForwardRow[]; chosenId?: string }) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const save = useAction((body: { forwardId: string; note: string }) => api(`/api/admin/crm/leads/${l.id}/project-choice`, { body }), {
    success: 'Choix du client enregistré',
    invalidate: REFRESH,
    // Le client s'est inscrit entre-temps : la fiche relue le montre
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'CLIENT_HAS_ACCOUNT') void qc.invalidateQueries({ queryKey: ['leads', l.id] });
    },
  });
  const others = quotes.filter((f) => f.forwardId !== chosenId);
  if (!others.length) return null;
  return (
    <>
      <Button onClick={() => setOpen(true)}>{chosenId ? 'Il a changé d’avis' : 'Enregistrer son choix'}</Button>
      <ModalForm<{ forwardId: string; note: string }>
        name="choix"
        draftId="choix-client"
        title="Enregistrer le choix du client"
        open={open}
        onOpenChange={setOpen}
        modalProps={{ destroyOnHidden: true }}
        submitter={{ searchConfig: { submitText: 'Enregistrer', resetText: 'Annuler' } }}
        onFinish={(v) => saved(save.mutateAsync({ forwardId: v.forwardId, note: v.note.trim() }))}
      >
        <Form.Item name="forwardId" label="Proposition retenue" rules={[{ required: true, message: 'Choisissez une proposition.' }]}>
          <Select placeholder="Professionnel" options={others.map((f) => ({ value: f.forwardId, label: `${f.proName}${f.amountMad === null ? '' : ` · ${fmtMad(f.amountMad)}`}` }))} />
        </Form.Item>
        <Form.Item name="note" label="Comment l’a-t-il dit ?" rules={[{ required: true, whitespace: true, message: 'Dites comment le client a donné son choix.' }, { min: 3, message: 'Trois caractères au moins.' }]}>
          <Input.TextArea rows={3} maxLength={1000} placeholder="Par téléphone le 12 janvier, par e-mail…" />
        </Form.Item>
        <Alert type="info" showIcon title="Le professionnel est prévenu" description="Ce choix n’ouvre pas les coordonnées du client : son accord pour ce professionnel se demande à part." />
      </ModalForm>
    </>
  );
}

/** Traitement complet d'une demande d'aménagement ou de travaux, dans la fiche du CRM. */
export function ProjectWork({ project: p, lead, clientName, onClose }: { project: ProjectDetail; lead: LeadDetail; clientName: string; onClose: () => void }) {
  const [form] = Form.useForm<{ note?: string }>();
  const closed = CLOSED.includes(p.status);
  const chosen = p.forwards.find((f) => isChosen(p, f));
  const quotes = quotesOf(p);
  const [adding, setAdding] = useState(false);
  const start = useAction((note: string) => api(`/api/admin/designbuild/projects/${p.id}/status`, { body: { status: 'in_progress', ...(note ? { note } : {}) } }), {
    success: 'Projet en cours : le client est prévenu',
    invalidate: REFRESH,
    onSuccess: () => {
      removeDraft('suivi-projet');
      form.resetFields();
    },
  });
  const choosing = !p.forwards.length || adding;
  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      <ProjectForwards forwards={p.forwards} lead={lead} isPicked={(f) => isChosen(p, f)} />
      {!closed && !chosen && quotes.length > 0 && (
        <Typography.Text type="secondary">{lead.requester?.id ? 'Le client choisit une proposition depuis son espace. Son choix s’affichera ici.' : 'Ce client n’a pas de compte : il ne peut pas choisir en ligne. Voyez son choix avec lui, puis enregistrez-le.'}</Typography.Text>
      )}
      {!closed && !lead.requester?.id && quotes.length > 0 && <Choice lead={lead} quotes={quotes} chosenId={chosen?.forwardId} />}
      {!closed && (
        <div>
          {choosing ? (
            <>
              <Typography.Title level={3} className="crm-sub">Choisir les professionnels</Typography.Title>
              <Forward key={p.forwards.length} p={p} clientName={clientName} />
            </>
          ) : (
            <Button onClick={() => setAdding(true)}>Solliciter d’autres professionnels</Button>
          )}
        </div>
      )}
      {!closed && p.forwards.length > 0 && (
        <Form form={form} name="avancement" layout="vertical">
          <KeepDraft id="suivi-projet" label="Suivi d’un projet" />
          <Typography.Title level={3} className="crm-sub">Avancement</Typography.Title>
          <Form.Item name="note" label="Note visible par le client">
            <Input.TextArea rows={2} maxLength={1000} />
          </Form.Item>
          <Space wrap>
            <Popconfirm title="Annoncer ce projet comme en cours ?" description="Le client est prévenu et lit la note." okText="Annoncer" cancelText="Annuler" onConfirm={() => start.mutate(String(form.getFieldValue('note') ?? '').trim())}>
              <Button loading={start.isPending}>{p.status === 'in_progress' ? 'Donner des nouvelles au client' : 'Projet en cours'}</Button>
            </Popconfirm>
            <Button onClick={onClose}>Clore la demande</Button>
          </Space>
        </Form>
      )}
      <ProjectTimeline p={p} />
    </Space>
  );
}

const STEPS: Record<string, string> = { quote_received: 'Devis reçu', quote_chosen: 'Proposition retenue', reopened: 'Rouverte', declined: 'Demande déclinée' };
/** Ce que le client lit dans son espace. */
function ProjectTimeline({ p }: { p: ProjectDetail }) {
  const show = useDisplay();
  if (!p.events.length) return null;
  return (
    <details className="crm-details">
      <summary>Ce que le client voit dans son espace ({p.events.length})</summary>
      <ul>
        {p.events.map((e) => (
          <li key={e.id}>
            <Typography.Text type="secondary">{fmtDate(e.createdAt)}</Typography.Text> {STEPS[e.type] ?? (PROJECT_STATUS[e.type] ? show.projectStatus(e.type) : 'Mise à jour')}
            {e.note && <div>{e.note}</div>}
          </li>
        ))}
      </ul>
    </details>
  );
}
