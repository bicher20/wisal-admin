'use client';

import { Form, Input, Modal, Select } from 'antd';
import { useEffect } from 'react';
import type { LostReason, Stage } from '@/lib/types';
import { KeepDraft } from '@/components/keep-draft';
import { stageDraft } from './use-crm';

/** Confirmation d'un changement d'étape : motif obligatoire pour une étape « perdue », note facultative. */
export function StageChangeModal({
  open,
  leadId,
  stage,
  lostReasons,
  pending,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  /** Demande déplacée : sa note ne doit pas être proposée pour une autre. */
  leadId?: string;
  stage: Stage | null;
  lostReasons: LostReason[];
  pending: boolean;
  onCancel: () => void;
  onConfirm: (v: { lostReason?: string; note?: string }) => void;
}) {
  const [form] = Form.useForm();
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
      onCancel={onCancel}
      onOk={() => void form.validateFields().then((v) => onConfirm({ lostReason: v.lostReason || undefined, note: v.note?.trim() || undefined }))}
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        <KeepDraft id={stageDraft(leadId, stage?.key)} />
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
