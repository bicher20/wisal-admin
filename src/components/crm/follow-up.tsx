'use client';

import { BellOutlined, FlagFilled, FlagOutlined } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Form, Input, Space, Tag, Typography } from 'antd';
import { useState } from 'react';
import { DateTimePicker } from '@/components/date-time';
import { KeepDraft } from '@/components/keep-draft';
import { api, ApiError, apiWithNewFields } from '@/lib/api';
import { removeDraft } from '@/lib/form-drafts';
import { fmtDateTime, horlogeMaroc, instantMaroc, isPast } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import type { LeadDetail } from '@/lib/types';

const INVALIDATE = [['leads'], ['overview']];
/** Neuf heures du matin, heure du Maroc, dans `days` jours ; un dimanche devient le lundi. */
export function morningIn(days: number): string {
  const d = horlogeMaroc().add(days, 'day');
  return instantMaroc(`${(d.day() === 0 ? d.add(1, 'day') : d).format('YYYY-MM-DD')}T09:00:00.000`);
}
const SHORTCUTS = [
  { label: 'Demain', days: 1 },
  { label: 'Dans 3 jours', days: 3 },
  { label: 'Dans une semaine', days: 7 },
];

/** Rappel daté d'une demande ouverte (API du 27/12/2026 ; la fiche ne le montre pas avant) : posé, changé ou retiré ici ; son responsable est prévenu une fois, à l'heure dite. */
export function FollowUp({ lead: l }: { lead: LeadDetail }) {
  const [form] = Form.useForm<{ at?: string | null; note?: string }>();
  const [editing, setEditing] = useState(false);
  const qc = useQueryClient();
  // Rappel affiché à l'ouverture : si un collègue l'a changé depuis, l'API refuse et la fiche relue montre le sien
  const seenAt = l.followUpAt ?? null;
  const [seen, setSeen] = useState(seenAt);
  const send = (body: { at: string | null; note: string | null; seenAt: string | null }) => apiWithNewFields(`/api/admin/crm/leads/${l.id}/follow-up`, { method: 'PATCH', body }, ['seenAt']);
  const onError = (e: unknown) => {
    if (e instanceof ApiError && e.code === 'FOLLOW_UP_CHANGED') void qc.invalidateQueries({ queryKey: ['leads'] });
  };
  const save = useAction((v: { at: string | null; note: string | null }) => send({ ...v, seenAt: seen }), {
    success: 'Rappel enregistré',
    invalidate: INVALIDATE,
    onError,
    onSuccess: () => {
      removeDraft('rappel');
      setEditing(false);
    },
  });
  const clear = useAction(() => send({ at: null, note: null, seenAt }), { success: 'Rappel retiré', invalidate: INVALIDATE, onError });
  const edit = () => {
    setSeen(seenAt);
    setEditing(true);
  };
  if (l.closedAt) return <Typography.Text type="secondary">Demande close.</Typography.Text>;
  if (!editing) {
    const late = isPast(l.followUpAt);
    return (
      <div data-testid="rappel">
        {l.followUpAt ? (
          <>
            <Tag icon={<BellOutlined />} color={late ? 'error' : 'processing'}>{late ? 'À faire depuis le' : 'Le'} {fmtDateTime(l.followUpAt)}</Tag>
            {l.followUpNote && <Typography.Paragraph style={{ margin: '4px 0 0', whiteSpace: 'pre-line' }}>{l.followUpNote}</Typography.Paragraph>}
          </>
        ) : (
          <Typography.Text type="secondary" style={{ display: 'block' }}>Aucun rappel posé.</Typography.Text>
        )}
        <Space style={{ display: 'flex', marginTop: 8 }} wrap>
          <Button size="small" onClick={edit}>{l.followUpAt ? 'Changer' : 'Poser un rappel'}</Button>
          {l.followUpAt && <Button size="small" loading={clear.isPending} onClick={() => clear.mutate(undefined)}>C’est fait</Button>}
        </Space>
      </div>
    );
  }
  return (
    <Form form={form} name="rappel" layout="vertical" initialValues={{ at: l.followUpAt, note: l.followUpNote ?? '' }} onFinish={(v) => save.mutate({ at: v.at ?? null, note: v.note?.trim() || null })}>
      <KeepDraft id="rappel" label="Rappel d’une demande" />
      <Space wrap size={4} style={{ marginBottom: 8 }}>
        {SHORTCUTS.map((s) => <Button key={s.days} size="small" onClick={() => form.setFieldValue('at', morningIn(s.days))}>{s.label}</Button>)}
      </Space>
      <Form.Item name="at" label="Date et heure" rules={[{ required: true, message: 'Choisissez une date.' }, { validator: (_, v?: string | null) => (isPast(v) ? Promise.reject(new Error('Choisissez une date à venir.')) : Promise.resolve()) }]}>
        <DateTimePicker style={{ width: '100%' }} />
      </Form.Item>
      <Form.Item name="note" label="Note">
        <Input.TextArea rows={2} maxLength={500} placeholder="Ce qu’il faudra dire ou demander" />
      </Form.Item>
      <Space>
        <Button type="primary" htmlType="submit" loading={save.isPending}>Enregistrer le rappel</Button>
        <Button onClick={() => setEditing(false)}>Annuler</Button>
      </Space>
    </Form>
  );
}

/** Priorité choisie par l'équipe. Rien avec une API qui ne la connaît pas. */
export function PriorityButton({ lead: l }: { lead: LeadDetail }) {
  const save = useAction((priority: 0 | 1) => api(`/api/admin/crm/leads/${l.id}/priority`, { method: 'PATCH', body: { priority } }), { success: 'Priorité enregistrée', invalidate: INVALIDATE });
  if (l.priority === undefined) return null;
  const high = l.priority > 0;
  return (
    <Button size="small" icon={high ? <FlagFilled /> : <FlagOutlined />} aria-pressed={high} {...(high ? { color: 'primary' as const, variant: 'outlined' as const } : {})} loading={save.isPending} onClick={() => save.mutate(high ? 0 : 1)}>
      {high ? 'Prioritaire' : 'Marquer prioritaire'}
    </Button>
  );
}
