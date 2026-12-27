'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Form, Popconfirm, Skeleton, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { Select } from '@/components/select';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { saved, useAction } from '@/lib/hooks';
import type { LeadDetail, Partner } from '@/lib/types';
import { leadContact } from './lead-contact';
import { sentTo } from './next-action';

const DAY = 24 * 3600_000;
/** Texte unique quand l'API en place ne connaît pas encore une fonction. */
export const NOT_YET = 'Cette fonction n’est pas encore disponible : elle le sera à la prochaine mise à jour du serveur.';
export const notYet = (e: unknown) => e instanceof ApiError && e.status === 404;

export const usePartners = (enabled = true) => useQuery({ queryKey: ['partners'], enabled, retry: false, queryFn: async () => (await api<{ items: Partner[] }>('/api/admin/partners')).items });

type State = { partnerId: string; name: string; state: 'accepted' | 'withdrawn' | 'requested' | 'none'; at: string | null; /** Dernière demande d'accord. */ askedAt: string | null; /** Coché par un visiteur à l'adresse d'un compte : au titulaire de confirmer (E1). */ toConfirm: boolean; /** Dernier retrait par le client. */ withdrawnAt: string | null; /** Structure du site liée. */ organization: string | null; active: boolean };

const time = (d: string | null) => (d ? new Date(d).getTime() : 0);

/**
 * Partenaires d'une demande, chacun dans l'état de son dernier événement (demandé, donné, retiré), puis ceux proposés pour sa rubrique.
 * L'API remet dans `consentRequests` un partenaire dont l'accord a été retiré : ce n'est pas une demande en attente. Null : API sans
 * accords nommés.
 */
export function partnerStates(l: LeadDetail | undefined, partners: Partner[] = []): State[] | null {
  if (!l?.consents) return null;
  const consents = l.consents;
  const pending = l.consentRequests ?? [];
  const names = new Map<string, string>();
  for (const c of consents) if (!names.has(c.partnerId)) names.set(c.partnerId, c.partnerName);
  for (const r of pending) if (!names.has(r.partnerId)) names.set(r.partnerId, r.partnerName);
  for (const p of partners) if (p.active && p.rubrics.includes(l.rubric) && !names.has(p.id)) names.set(p.id, p.name);
  return [...names].map(([partnerId, name]) => {
    const mine = consents.filter((c) => c.partnerId === partnerId);
    const given = mine.find((c) => !c.withdrawnAt);
    const withdrawn = mine.map((c) => c.withdrawnAt).filter((x) => x !== null).sort().at(-1) ?? null;
    const asks = l.events.filter((e) => e.meta?.kind === 'consent_requested' && e.meta.partnerId === partnerId).sort((a, b) => time(a.createdAt) - time(b.createdAt));
    const askedAt = asks.at(-1)?.createdAt ?? null;
    const toConfirm = asks.at(-1)?.meta?.origin === 'form';
    const partner = partners.find((p) => p.id === partnerId);
    // Partenaire absent de la liste (droit manquant) : rien ne dit qu'il est fermé
    const base = { partnerId, name: given?.partnerName ?? name, askedAt, toConfirm, withdrawnAt: withdrawn, organization: partner?.organizationName ?? null, active: partner?.active ?? true };
    if (given) return { ...base, state: 'accepted', at: given.grantedAt };
    if (pending.some((r) => r.partnerId === partnerId) && (!withdrawn || time(askedAt) > time(withdrawn))) return { ...base, state: 'requested', at: askedAt };
    return withdrawn ? { ...base, state: 'withdrawn', at: withdrawn } : { ...base, state: 'none', at: null };
  });
}

/** `fresh` : relue à l'ouverture (transmission). Sinon la fiche que la page vient de charger suffit. */
const useLead = (id: string | undefined, enabled = true, fresh = false) => useQuery({ queryKey: ['leads', id], enabled: enabled && !!id, ...(fresh ? { staleTime: 0 } : {}), retry: false, queryFn: () => api<LeadDetail>(`/api/admin/crm/leads/${id}`) });

/** Accords du client, partenaire par partenaire : date, retrait, et demande d'accord. Rien si l'API ne les connaît pas. */
export function LeadConsents({ lead: l }: { lead: LeadDetail }) {
  const leadId = l.id;
  const qc = useQueryClient();
  const known = !!l.consents;
  const partners = usePartners(known);
  const ask = useAction((partnerId: string) => api(`/api/admin/crm/leads/${leadId}/consent-requests`, { body: { partnerId } }), {
    success: 'Accord demandé au client',
    invalidate: [['leads', leadId]],
    onError: (e) => {
      // Adresse effacée, ou accord donné entre-temps : la fiche relue le montre
      if (e instanceof ApiError && ['NO_CLIENT_EMAIL', 'ALREADY_REQUESTED'].includes(e.code)) void qc.invalidateQueries({ queryKey: ['leads', leadId] });
    },
  });
  // Heure de l'affichage : rendu stable
  const [now] = useState(() => Date.now());
  if (!known) return <Typography.Text type="secondary">Accords par partenaire. {NOT_YET}</Typography.Text>;
  const rows = partnerStates(l, partners.data)!;
  const contact = leadContact(l);
  const noMail = !contact.email;
  // Professionnels sollicités depuis la fiche : la demande est déjà dans leur espace, rien à leur envoyer
  const pros = new Set(l.events.filter((e) => e.meta?.kind === 'project_forwarded').map((e) => e.meta!.partnerId));
  /** Accord coché dans le formulaire, sans connexion : pas celui du titulaire du compte de même adresse (E1). */
  const unsigned = (partnerId: string) => contact.guest && l.events.some((e) => e.meta?.kind === 'consent_granted' && e.meta.partnerId === partnerId && e.meta.origin === 'form' && !e.actorId);
  const blocked = (s: State) => {
    if (l.closedAt) return 'Cette demande est clôturée.';
    if (!s.active) return 'Ce partenaire est désactivé.';
    if (noMail) return 'Ce client n’a pas d’adresse e-mail.';
    if (s.askedAt && !s.toConfirm && now - new Date(s.askedAt).getTime() < DAY) return 'Déjà demandé dans les dernières 24 heures.';
    return null;
  };
  return (
    <div data-testid="accords">
      <Table<State>
        rowKey="partnerId"
        size="small"
        pagination={false}
        dataSource={rows}
        locale={{ emptyText: 'Aucun partenaire proposé pour cette rubrique.' }}
        columns={[
          { title: 'Partenaire', dataIndex: 'name', render: (_, s) => <><span>{s.name}</span>{s.organization && <Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }}>structure {s.organization}</Typography.Text>}</> },
          {
            title: 'Accord du client',
            render: (_, s) =>
              s.state === 'accepted' ? <><Tag color="success">Accepté le {fmtDate(s.at)}</Tag>{unsigned(s.partnerId) && <Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }}>coché dans le formulaire, sans connexion</Typography.Text>}</>
              : s.state === 'withdrawn' ? <Tag color="error">Retiré le {fmtDate(s.at)}</Tag>
              : s.state === 'requested' && s.toConfirm ? <><Tag color="gold">À confirmer par le client</Tag><Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }}>coché dans le formulaire sans connexion : ne vaut pas accord</Typography.Text></>
              : s.state === 'requested' ? <Tag color="processing">Demandé{s.at ? ` le ${fmtDate(s.at)}` : ''}, sans réponse</Tag>
              : <Tag>Pas encore demandé</Tag>,
          },
          {
            title: 'Envoi du dossier',
            onCell: () => ({ style: { minWidth: 150 } }),
            render: (_, s) => {
              const sent = sentTo(l, s.partnerId);
              if (sent?.meta?.kind === 'project_forwarded') return <Typography.Text>Demande ouverte dans son espace le {fmtDate(sent.createdAt)}</Typography.Text>;
              if (sent) return <Typography.Text>Noté par l’équipe le {fmtDate(sent.createdAt)}</Typography.Text>;
              return s.state === 'accepted' && !pros.has(s.partnerId) ? <Typography.Text strong>À envoyer, puis à noter</Typography.Text> : <Typography.Text type="secondary">—</Typography.Text>;
            },
          },
          {
            title: '',
            align: 'end',
            render: (_, s) => {
              if (s.state === 'accepted') return null;
              const why = blocked(s);
              const button = (
                <Button size="small" disabled={!!why} loading={ask.isPending && ask.variables === s.partnerId} onClick={s.withdrawnAt ? undefined : () => ask.mutate(s.partnerId)}>
                  {(s.askedAt && !s.toConfirm) || s.withdrawnAt ? 'Demander de nouveau' : 'Demander l’accord'}
                </Button>
              );
              if (why || !s.withdrawnAt) return <Tooltip title={why}>{button}</Tooltip>;
              // Le client a dit non : on ne le relance pas d'un clic
              return (
                <Popconfirm title={`Ce client a retiré son accord le ${fmtDateTime(s.withdrawnAt)}.`} description="Ne le lui redemandez que s’il a changé d’avis ou si vous en avez parlé avec lui." okText="Demander quand même" cancelText="Annuler" onConfirm={() => saved(ask.mutateAsync(s.partnerId))}>
                  {button}
                </Popconfirm>
              );
            },
          },
        ]}
      />
      <Space orientation="vertical" size={2} style={{ marginTop: 8 }}>
        {noMail && <Typography.Text type="secondary">Ce client n’a pas d’adresse e-mail : son accord ne peut pas lui être demandé d’ici.</Typography.Text>}
        {partners.error && <Typography.Text type="secondary">Liste des partenaires non chargée : seuls ceux déjà liés à cette demande sont montrés.</Typography.Text>}
        {l.partnerConsentAt && <Typography.Text type="secondary">Ancien accord général du {fmtDate(l.partnerConsentAt)} : gardé comme historique, il ne permet plus de transmettre.</Typography.Text>}
      </Space>
    </div>
  );
}

/** Dit avant de noter une transmission, ou de déplacer la demande : l'admin n'envoie rien à un partenaire. */
export const NothingSent = ({ moving }: { moving?: boolean }) => (
  <Alert
    type="info"
    showIcon
    style={{ marginBottom: 16 }}
    title={moving ? 'Changer d’étape n’envoie rien' : 'Rien ne part d’ici'}
    description={moving ? 'Envoyez le dossier au partenaire par vos moyens, puis notez cet envoi dans « Noter un échange ». Le client voit sa demande « transmise » quand les deux sont faits.' : 'Envoyez d’abord le dossier au partenaire par vos moyens, puis gardez-en la trace ici. Le client voit sa demande « transmise » quand elle est aussi à l’étape « Transmis au partenaire ».'}
  />
);

const WHY = { withdrawn: 'accord retiré', requested: 'accord demandé, pas encore donné', none: 'accord pas encore demandé' };

/** Ce que la transmission d'une demande peut proposer, accords relus à l'ouverture. `named` faux : API sans accords nommés, rien à choisir. */
export function useTransmission(leadId: string | undefined, enabled: boolean) {
  const lead = useLead(leadId, enabled, true);
  const partners = usePartners(enabled && !!lead.data?.consents);
  const states = enabled ? partnerStates(lead.data, partners.data) : null;
  const accepted = (states ?? []).filter((s) => s.state === 'accepted');
  return { loading: enabled && (lead.isPending || lead.isFetching), error: enabled ? lead.error : null, retry: () => void lead.refetch(), named: !!states, states: states ?? [], accepted, only: accepted.length === 1 ? accepted[0]!.partnerId : undefined };
}

/** À qui transmettre : un partenaire sans accord est visible, jamais choisissable, avec la raison. */
export function PartnerField({ t }: { t: ReturnType<typeof useTransmission> }) {
  const form = Form.useFormInstance();
  // Un seul accord, relu à l'ouverture : déjà choisi. Dès que la liste change, plus aucun choix d'office
  const first = useRef<string | null>(null);
  const ready = !t.loading && !t.error && t.named;
  const ids = t.accepted.map((s) => s.partnerId).join(',');
  useEffect(() => {
    if (!ready || first.current === ids) return;
    form.setFieldValue('partnerId', first.current === null ? t.only : undefined);
    first.current = ids;
  }, [form, ready, ids, t.only]);
  if (t.loading) return <Skeleton active paragraph={{ rows: 1 }} />;
  if (t.error) return <Alert type="error" showIcon style={{ marginBottom: 16 }} title="Accords du client non chargés" description="Rien ne peut être transmis sans les relire." action={<Button size="small" onClick={t.retry}>Réessayer</Button>} />;
  if (!t.named) return null;
  if (!t.accepted.length) return <Alert type="warning" showIcon style={{ marginBottom: 16 }} title="Ce client n’a accepté aucun partenaire" description="Demandez d’abord son accord depuis la fiche de la demande, carte « Accords du client »." />;
  return (
    <Form.Item name="partnerId" label="Transmettre à" rules={[{ required: true, message: 'Choisissez à qui vous transmettez.' }]}>
      <Select placeholder="Partenaire accepté par le client" options={t.states.map((s) => ({ value: s.partnerId, disabled: s.state !== 'accepted', label: `${s.name}${s.organization ? `, structure ${s.organization}` : ''}${s.state === 'accepted' ? '' : ` (${WHY[s.state]})`}` }))} />
    </Form.Item>
  );
}
