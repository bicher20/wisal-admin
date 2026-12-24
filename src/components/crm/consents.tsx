'use client';

import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Form, Select, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import type { LeadDetail, Partner } from '@/lib/types';
import { leadContact } from './lead-contact';

const DAY = 24 * 3600_000;
/** Texte unique quand l'API en place ne connaît pas encore une fonction. */
export const NOT_YET = 'Cette fonction n’est pas encore disponible : elle le sera à la prochaine mise à jour du serveur.';
export const notYet = (e: unknown) => e instanceof ApiError && e.status === 404;

export const usePartners = (enabled = true) => useQuery({ queryKey: ['partners'], enabled, retry: false, queryFn: async () => (await api<{ items: Partner[] }>('/api/admin/partners')).items });

type State = { partnerId: string; name: string; state: 'accepted' | 'withdrawn' | 'requested' | 'none'; at: string | null; /** Dernière demande d'accord. */ askedAt: string | null; active: boolean };

/** Partenaires d'une demande : acceptés, retirés, sollicités, puis ceux proposés pour sa rubrique. Null : API sans accords nommés. */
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
    const askedAt = l.events.filter((e) => e.meta?.kind === 'consent_requested' && e.meta.partnerId === partnerId).map((e) => e.createdAt).sort().at(-1) ?? null;
    // Partenaire absent de la liste (droit manquant) : rien ne dit qu'il est fermé
    const base = { partnerId, name: given?.partnerName ?? name, askedAt, active: partners.find((p) => p.id === partnerId)?.active ?? true };
    if (given) return { ...base, state: 'accepted', at: given.grantedAt };
    if (pending.some((r) => r.partnerId === partnerId)) return { ...base, state: 'requested', at: askedAt };
    return withdrawn ? { ...base, state: 'withdrawn', at: withdrawn } : { ...base, state: 'none', at: null };
  });
}

/** `fresh` : relue à l'ouverture (transmission). Sinon la fiche que la page vient de charger suffit. */
const useLead = (id: string | undefined, enabled = true, fresh = false) => useQuery({ queryKey: ['leads', id], enabled: enabled && !!id, ...(fresh ? { staleTime: 0 } : {}), retry: false, queryFn: () => api<LeadDetail>(`/api/admin/crm/leads/${id}`) });

/** Accords du client, partenaire par partenaire : date, retrait, et demande d'accord. Rien si l'API ne les connaît pas. */
export function LeadConsents({ lead: l }: { lead: LeadDetail }) {
  const leadId = l.id;
  const known = !!l.consents;
  const partners = usePartners(known);
  const ask = useAction((partnerId: string) => api(`/api/admin/crm/leads/${leadId}/consent-requests`, { body: { partnerId } }), {
    success: 'Accord demandé au client',
    invalidate: [['leads', leadId]],
  });
  // Heure de l'affichage : rendu stable
  const [now] = useState(() => Date.now());
  if (!known) return <Typography.Text type="secondary">Accords par partenaire. {NOT_YET}</Typography.Text>;
  const rows = partnerStates(l, partners.data)!;
  const noMail = !leadContact(l).email;
  const blocked = (s: State) => {
    if (l.closedAt) return 'Cette demande est clôturée.';
    if (!s.active) return 'Ce partenaire est désactivé.';
    if (noMail) return 'Ce client n’a pas d’adresse e-mail.';
    if (s.askedAt && now - new Date(s.askedAt).getTime() < DAY) return 'Déjà demandé dans les dernières 24 heures.';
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
          { title: 'Partenaire', dataIndex: 'name', render: (_, s) => <span>{s.name}</span> },
          {
            title: 'Accord du client',
            render: (_, s) =>
              s.state === 'accepted' ? <Tag color="success">Accepté le {fmtDateTime(s.at)}</Tag>
              : s.state === 'withdrawn' ? <Tag color="error">Retiré le {fmtDateTime(s.at)}</Tag>
              : s.state === 'requested' ? <Tag color="processing">Demandé{s.at ? ` le ${fmtDateTime(s.at)}` : ''}, sans réponse</Tag>
              : <Tag>Pas encore demandé</Tag>,
          },
          {
            title: '',
            align: 'end',
            render: (_, s) => {
              if (s.state === 'accepted') return null;
              const why = blocked(s);
              return (
                <Tooltip title={why}>
                  <Button size="small" disabled={!!why} loading={ask.isPending && ask.variables === s.partnerId} onClick={() => ask.mutate(s.partnerId)}>
                    {s.askedAt ? 'Demander de nouveau' : 'Demander l’accord'}
                  </Button>
                </Tooltip>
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

/** Les mêmes, pour une demande que la page n'a pas chargée (projet). Rien si elle n'est pas lisible avec ce rôle. */
export function LeadConsentsOf({ leadId }: { leadId: string }) {
  const lead = useLead(leadId);
  return lead.data ? <LeadConsents lead={lead.data} /> : null;
}

const WHY = { withdrawn: 'accord retiré', requested: 'accord demandé, pas encore donné', none: 'accord pas encore demandé' };

/** Ce que la transmission d'une demande peut proposer. `named` faux : API sans accords nommés, rien à choisir. */
export function useTransmission(leadId: string | undefined, enabled: boolean) {
  const lead = useLead(leadId, enabled, true);
  const partners = usePartners(enabled && !!lead.data?.consents);
  const states = enabled ? partnerStates(lead.data, partners.data) : null;
  const accepted = (states ?? []).filter((s) => s.state === 'accepted');
  return { loading: enabled && lead.isPending, error: enabled && !lead.data ? lead.error : null, named: !!states, states: states ?? [], accepted, only: accepted.length === 1 ? accepted[0]!.partnerId : undefined };
}

/** À qui transmettre : un partenaire sans accord est visible, jamais choisissable, avec la raison. */
export function PartnerField({ t }: { t: ReturnType<typeof useTransmission> }) {
  if (t.error) return <Alert type="error" showIcon style={{ marginBottom: 16 }} title="Accords du client non chargés : fermez puis réessayez." />;
  if (!t.named) return null;
  if (!t.accepted.length) return <Alert type="warning" showIcon style={{ marginBottom: 16 }} title="Ce client n’a accepté aucun partenaire" description="Demandez d’abord son accord depuis la fiche de la demande, carte « Accords du client »." />;
  return (
    <Form.Item name="partnerId" label="Transmettre à" initialValue={t.only} rules={[{ required: true, message: 'Choisissez à qui vous transmettez.' }]}>
      <Select placeholder="Partenaire accepté par le client" options={t.states.map((s) => ({ value: s.partnerId, disabled: s.state !== 'accepted', label: s.state === 'accepted' ? s.name : `${s.name} (${WHY[s.state]})` }))} />
    </Form.Item>
  );
}
