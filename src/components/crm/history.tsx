'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Button, Checkbox, Form, Input, Timeline, Typography } from 'antd';
import { useState } from 'react';
import { KeepDraft } from '@/components/keep-draft';
import { Select } from '@/components/select';
import { api, ApiError, apiWithNewFields } from '@/lib/api';
import { removeDraft } from '@/lib/form-drafts';
import { fmtDate, fmtDateTime, fmtMad, isPast } from '@/lib/format';
import { inOrder, useAction } from '@/lib/hooks';
import { ACTIVITY_TYPES, EVENT_TYPES } from '@/lib/labels';
import type { LeadDetail, LeadEvent, LostReason, Stage } from '@/lib/types';
import { NothingSent, PartnerField, useTransmission } from './consents';

const FORWARDED = 'transferred_to_partner';
/** Ce que dit une note automatique de l'API (`meta.kind`). */
const NOTES: Record<string, string> = {
  consent_requested: 'Accord demandé',
  consent_granted: 'Accord donné',
  consent_withdrawn: 'Accord retiré',
  pro_quote: 'Devis reçu',
  pro_declined: 'Demande déclinée par un professionnel',
  project_forwarded: 'Demande envoyée à un professionnel',
  project_cancelled: 'Projet annulé',
  quote_chosen: 'Proposition retenue par le client',
  project_completed: 'Projet terminé',
  follow_up: 'Rappel',
  priority: 'Priorité',
  repeated_request: 'Même demande renvoyée par le client',
  project_reopened: 'Demande rouverte pour le client',
  consent_expired: 'Accord à redemander',
};
const BY_PRO = ['pro_quote', 'pro_declined'];

/** Qui a agi. Le client et les professionnels ne sont pas « l'équipe » : leur nom n'est pas dans la liste du personnel. */
export function actorOf(e: LeadEvent, l: Pick<LeadDetail, 'requester'>, staffName: (id: string) => string): string {
  if (e.actorKind && e.actorKind !== 'system') {
    if (e.actorKind === 'team') return e.actorName || staffName(e.actorId ?? '');
    return e.actorName ? `${e.actorName} (${e.actorKind === 'client' ? 'client' : 'professionnel'})` : e.actorKind === 'client' ? 'Client' : 'Professionnel';
  }
  if (BY_PRO.includes(String(e.meta?.kind))) return 'Professionnel';
  if (e.meta?.kind === 'project_cancelled' && e.actorId) return 'Client';
  if (!e.actorId) return e.type === 'created' ? 'Visiteur' : e.meta?.kind === 'consent_granted' && e.meta.origin === 'form' ? 'Formulaire, sans connexion' : 'Automatique';
  return e.actorId === l.requester?.id ? 'Client' : staffName(e.actorId);
}

/** Titre et précisions d'une ligne d'historique, sans identifiant technique. */
export function describeEvent(e: LeadEvent, ctx: { stages: Stage[]; lostReasons: LostReason[]; staffName: (id: string) => string }): { title: string; detail?: string } {
  const m = e.meta ?? {};
  const kind = String(m.kind);
  const name = [m.partnerName, m.proName].find((x): x is string => typeof x === 'string') ?? '';
  const title = kind === 'consent_requested' && m.origin === 'form' ? 'Accord coché dans le formulaire, à confirmer par le titulaire du compte' : (NOTES[kind] ?? EVENT_TYPES[e.type] ?? e.type);
  const detail: string[] = [];
  // L'API écrit la phrase entière dans `body` depuis le 27/12/2026 : ne pas la répéter
  if (!e.body && kind === 'pro_quote' && typeof m.amountMad === 'number') detail.push(fmtMad(m.amountMad));
  if (!e.body && kind === 'pro_declined' && typeof m.reason === 'string') detail.push(`Motif : ${m.reason}`);
  if (kind === 'project_forwarded') detail.push(m.contactShared ? 'Avec les coordonnées du client.' : 'Besoin seulement, sans les coordonnées du client.');
  if (e.type === 'stage_changed') {
    const s = ctx.stages.find((x) => x.key === m.stage || x.id === m.to);
    if (s) detail.push(`Nouvelle étape : ${s.label}`);
    if (m.lostReason) detail.push(`Motif : ${ctx.lostReasons.find((r) => r.key === m.lostReason)?.label ?? String(m.lostReason)}`);
  }
  if (e.type === 'assigned') {
    const to = m.to ?? m.assigneeId;
    detail.push(typeof to === 'string' ? `À ${ctx.staffName(to)}` : 'À personne');
  }
  return { title: name ? `${title} : ${name}` : title, ...(detail.length ? { detail: detail.join(' · ') } : {}) };
}

/** Compte rendu d'un échange. Le type n'est jamais choisi d'office : un appel, un e-mail ou un WhatsApp compte comme première réponse. */
export function ActivityForm({ lead: l }: { lead: LeadDetail }) {
  const qc = useQueryClient();
  const [form] = Form.useForm();
  const due = !l.closedAt && isPast(l.followUpAt);
  const add = useAction(({ clear, ...v }: { type: string; body: string; partnerId?: string; clear: boolean }) => {
    const note = () => api(`/api/admin/crm/leads/${l.id}/activities`, { body: v });
    // Seul le rappel affiché est fait : celui qu'un collègue vient de poser à la place reste
    const done = () => apiWithNewFields(`/api/admin/crm/leads/${l.id}/follow-up`, { method: 'PATCH', body: { at: null, note: null, seenAt: l.followUpAt ?? null } }, ['seenAt']).catch((e: unknown) => {
      if (!(e instanceof ApiError) || e.code !== 'FOLLOW_UP_CHANGED') throw e;
    });
    return clear ? inOrder([note, done]) : note();
  }, {
    success: 'Ajouté à l’historique',
    invalidate: [['leads'], ['overview']],
    onSuccess: () => {
      form.resetFields();
      removeDraft('activite');
    },
    onError: (e) => {
      if (e instanceof ApiError && ['NO_PARTNER_CONSENT', 'PARTNER_REQUIRED'].includes(e.code)) void qc.invalidateQueries({ queryKey: ['leads', l.id] });
    },
  });
  const type = Form.useWatch('type', form) as string | undefined;
  const forwarding = type === FORWARDED;
  const answering = ['call', 'email', 'whatsapp'].includes(type ?? '');
  const t = useTransmission(l.id, forwarding);
  const help = type === 'note' ? 'Une note reste interne et ne compte pas comme une réponse au client.' : answering && !l.firstContactAt ? 'Comptera comme première réponse au client.' : undefined;
  return (
    <Form form={form} name="echange" layout="vertical" onFinish={(v) => add.mutate({ clear: due && answering && v.done !== false, type: v.type, body: v.body.trim(), ...(v.type === FORWARDED && v.partnerId ? { partnerId: v.partnerId } : {}) })}>
      <KeepDraft id="activite" label="Compte rendu d’une demande" />
      <Form.Item name="type" label="Qu’avez-vous fait ?" extra={help} rules={[{ required: true, message: 'Dites ce que vous avez fait.' }]}>
        <Select placeholder="Appel, e-mail, WhatsApp, note…" options={Object.entries(ACTIVITY_TYPES).map(([value, label]) => ({ value, label }))} />
      </Form.Item>
      {forwarding && (
        <>
          <NothingSent />
          <PartnerField t={t} />
        </>
      )}
      <Form.Item name="body" label="Compte rendu" rules={[{ required: true, whitespace: true, message: 'Écrivez un compte rendu.' }]}>
        <Input.TextArea autoSize={{ minRows: 2, maxRows: 8 }} placeholder="Ce qui a été dit, et la suite prévue" maxLength={5000} />
      </Form.Item>
      {due && answering && (
        <Form.Item name="done" valuePropName="checked" initialValue>
          <Checkbox>Le rappel du {fmtDate(l.followUpAt)} est fait : le retirer</Checkbox>
        </Form.Item>
      )}
      <Button htmlType="submit" loading={add.isPending} disabled={forwarding && (t.loading || !!t.error || (t.named && !t.accepted.length))}>
        Ajouter
      </Button>
    </Form>
  );
}

const SHORT = 8;
const COLORS: Record<string, string> = { sla_escalated: 'red', stage_changed: 'blue', recontact_due: 'blue' };

/** Historique, le plus récent d'abord ; les plus anciens se déplient. */
export function History({ lead: l, stages, lostReasons, staffName }: { lead: LeadDetail; stages: Stage[]; lostReasons: LostReason[]; staffName: (id: string) => string }) {
  const [all, setAll] = useState(false);
  const events = [...l.events].reverse();
  const shown = all ? events : events.slice(0, SHORT);
  if (!events.length) return <Typography.Text type="secondary">Rien pour l’instant.</Typography.Text>;
  return (
    <>
      <Timeline
        items={shown.map((e) => {
          const d = describeEvent(e, { stages, lostReasons, staffName });
          return {
            key: e.id,
            color: COLORS[e.type] ?? 'gray',
            content: (
              <>
                <Typography.Text strong>{d.title}</Typography.Text>
                {d.detail && <div>{d.detail}</div>}
                {e.body && <div style={{ whiteSpace: 'pre-line' }}>{e.body}</div>}
                <Typography.Text type="secondary" style={{ display: 'block', fontSize: 14 }}>
                  {fmtDateTime(e.createdAt)} · {actorOf(e, l, staffName)}
                </Typography.Text>
              </>
            ),
          };
        })}
      />
      {events.length > SHORT && (
        <Button type="link" size="small" onClick={() => setAll((v) => !v)}>
          {all ? 'Réduire' : `Voir tout l’historique (${events.length})`}
        </Button>
      )}
    </>
  );
}
