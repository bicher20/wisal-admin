'use client';

import { Alert, Form, Input, Modal } from 'antd';
import { Select } from '@/components/select';
import { useEffect } from 'react';
import type { Lead, LostReason, Stage } from '@/lib/types';
import { KeepDraft } from '@/components/keep-draft';
import { NothingSent, PartnerField, useTransmission } from './consents';
import { stageDraft } from './use-crm';

/** Étape qui annonce la transmission au client : elle demande à quel partenaire. */
export const TRANSFERRED = 'transferred';

/** Ce qu'une clôture entraîne pour une demande d'aménagement ou de travaux. Rien pour les autres. */
export const closingNotice = (l: Pick<Lead, 'rubric' | 'closedAt'> | undefined, stage: Stage | null | undefined) =>
  l && stage && stage.kind !== 'open' && !l.closedAt && ['design', 'build'].includes(l.rubric) ? 'Le projet d’aménagement ou de travaux sera clos aussi. Le client et les professionnels sont prévenus.' : undefined;

/** Étape qui vaut un premier contact, alors qu'aucun n'est noté : le rappel promis disparaît des deux côtés. */
export const contactNotice = (l: Pick<Lead, 'firstContactAt' | 'closedAt'> | undefined, stage: Stage | null | undefined) =>
  l && stage && stage.kind === 'open' && stage.key !== 'contacted' && stage.countsAsContact && !l.firstContactAt && !l.closedAt ? 'Cette étape vaut un premier contact : le rappel promis au client ne sera plus affiché. Appelez-le d’abord si ce n’est pas fait.' : undefined;

/** Confirmation d'un changement d'étape : motif obligatoire pour une étape « perdue », partenaire pour une transmission, note facultative. */
export function StageChangeModal({
  open,
  leadId,
  stage,
  lostReasons,
  pending,
  notice,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  /** Demande déplacée : sa note ne doit pas être proposée pour une autre. */
  leadId?: string;
  stage: Stage | null;
  lostReasons: LostReason[];
  pending: boolean;
  /** Conséquence à dire avant de confirmer. */
  notice?: string;
  onCancel: () => void;
  onConfirm: (v: { lostReason?: string; note?: string; partnerId?: string }) => void;
}) {
  const [form] = Form.useForm();
  const t = useTransmission(leadId, open && stage?.key === TRANSFERRED);
  useEffect(() => {
    if (open) form.resetFields();
  }, [open, form]);
  return (
    <Modal
      open={open}
      title={stage ? `Passer à « ${stage.label} »` : ''}
      okText="Confirmer"
      cancelText="Annuler"
      confirmLoading={pending}
      okButtonProps={{ disabled: t.loading || !!t.error || (t.named && !t.accepted.length) }}
      onCancel={onCancel}
      onOk={() => void form.validateFields().then((v) => onConfirm({ lostReason: v.lostReason || undefined, note: v.note?.trim() || undefined, ...(v.partnerId ? { partnerId: v.partnerId } : {}) }), () => undefined)}
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        <KeepDraft id={stageDraft(leadId, stage?.key)} />
        {notice && <Alert type="warning" showIcon style={{ marginBottom: 16 }} title={notice} />}
        {open && stage?.key === TRANSFERRED && (
          <>
            <NothingSent moving />
            <PartnerField t={t} />
          </>
        )}
        {stage?.kind === 'lost' && (
          <Form.Item name="lostReason" label="Motif" rules={[{ required: true, message: 'Choisissez un motif.' }]}>
            <Select options={lostReasons.filter((r) => r.active).map((r) => ({ value: r.key, label: r.label }))} placeholder="Motif de perte" />
          </Form.Item>
        )}
        <Form.Item name="note" label="Note (facultatif)">
          <Input.TextArea rows={3} maxLength={3000} showCount />
        </Form.Item>
      </Form>
    </Modal>
  );
}
