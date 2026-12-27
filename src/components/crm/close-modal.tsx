'use client';

import { Alert, Form, Input, Modal, Radio } from 'antd';
import { Select } from '@/components/select';
import { KeepDraft } from '@/components/keep-draft';
import { apiWithNewFields } from '@/lib/api';
import { removeDraft } from '@/lib/form-drafts';
import { useAction } from '@/lib/hooks';
import type { LeadDetail, LostReason, Stage } from '@/lib/types';
import { stageDraft, useStageChange } from './use-crm';

type Values = { outcome: 'won' | 'lost'; lostReason?: string; note?: string };

/**
 * Clôture d'une demande, en un seul geste : aboutie, ou sans suite avec son motif. `projectId` : projet d'aménagement ou de travaux
 * lié, clos avec elle ; sa note est alors lue par le client.
 */
export function CloseModal({ open, lead: l, projectId, stages, lostReasons, onDone }: { open: boolean; lead: LeadDetail; projectId: string | null; stages: Stage[]; lostReasons: LostReason[]; onDone: () => void }) {
  const [form] = Form.useForm<Values>();
  const draft = stageDraft(l.id, 'cloture');
  const done = () => {
    removeDraft(draft);
    form.resetFields();
    onDone();
  };
  const outcome = Form.useWatch('outcome', form);
  const byStage = useStageChange(done);
  const byProject = useAction(({ id, ...body }: { id: string; status: string; note?: string; lostReason?: string }) => apiWithNewFields(`/api/admin/designbuild/projects/${id}/status`, { body }, ['lostReason']), {
    success: 'Demande close',
    invalidate: [['db-project'], ['leads'], ['overview']],
    onSuccess: done,
  });
  const stageOf = (kind: 'won' | 'lost') => stages.filter((s) => s.active && s.kind === kind).sort((a, b) => a.position - b.position)[0];
  const submit = (v: Values) => {
    const note = v.note?.trim() || undefined;
    const lostReason = v.outcome === 'lost' ? v.lostReason : undefined;
    if (projectId) return byProject.mutate({ id: projectId, status: v.outcome === 'won' ? 'completed' : 'cancelled', ...(note ? { note } : {}), ...(lostReason ? { lostReason } : {}) });
    byStage.mutate({ id: l.id, stage: stageOf(v.outcome)!.key, seenStage: l.stage, ...(lostReason ? { lostReason } : {}), ...(note ? { note } : {}) });
  };
  return (
    <Modal
      open={open}
      title="Clore la demande"
      okText={outcome === 'lost' ? 'Clore sans suite' : 'Clore la demande'}
      okButtonProps={{ danger: outcome === 'lost' }}
      cancelText="Annuler"
      confirmLoading={byStage.isPending || byProject.isPending}
      onCancel={onDone}
      onOk={() => void form.validateFields().then(submit, () => undefined)}
      destroyOnHidden
    >
      <Form form={form} name="cloture" layout="vertical">
        <KeepDraft id={draft} label="Clôture d’une demande" />
        <Form.Item name="outcome" label="Résultat" rules={[{ required: true, message: 'Choisissez le résultat.' }]}>
          <Radio.Group
            options={[
              { value: 'won', label: projectId ? 'Aboutie : le projet est terminé' : 'Aboutie', disabled: !projectId && !stageOf('won') },
              { value: 'lost', label: projectId ? 'Sans suite : la demande est annulée' : 'Sans suite', disabled: !projectId && !stageOf('lost') },
            ]}
            style={{ display: 'grid', gap: 8 }}
          />
        </Form.Item>
        {outcome === 'lost' && (
          <Form.Item name="lostReason" label="Motif" extra="Lu par l’équipe seulement." rules={[{ required: true, message: 'Choisissez un motif.' }]}>
            <Select options={lostReasons.filter((r) => r.active).map((r) => ({ value: r.key, label: r.label }))} placeholder="Pourquoi la demande s’arrête" />
          </Form.Item>
        )}
        <Form.Item name="note" label={projectId ? 'Note visible par le client' : 'Note interne'}>
          <Input.TextArea rows={3} maxLength={projectId ? 1000 : 3000} showCount />
        </Form.Item>
        {projectId && <Alert type="warning" showIcon title="Le client est prévenu" description={outcome === 'lost' ? 'Les professionnels sollicités le sont aussi, et ne peuvent plus envoyer de devis.' : 'Plus aucun devis ne peut être envoyé.'} />}
      </Form>
    </Modal>
  );
}
