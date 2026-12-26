'use client';

import { Tag } from 'antd';
import { Select } from '@/components/select';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { CRM_COLORS, useCrmLabels, type CrmColor } from './api';

export type CrmLabelChip = { id: string; name: string; color: CrmColor };

/** Étiquettes internes d'un lead ou d'une organisation (équipe commerciale). Enregistrement immédiat. */
export function CrmLabelSelect({ target, id, value, invalidate }: { target: 'leads' | 'organizations'; id: string; value: CrmLabelChip[]; invalidate: readonly unknown[][] }) {
  const labels = useCrmLabels();
  const save = useAction((labelIds: string[]) => api(`/api/admin/crm-labels/${target}/${id}`, { method: 'PUT', body: { labelIds } }), { success: 'Étiquettes enregistrées', invalidate: [...invalidate] });
  const options = (labels.data?.items ?? []).map((l) => ({ value: l.id, label: l.name, color: l.color }));
  for (const v of value) if (!options.some((o) => o.value === v.id)) options.push({ value: v.id, label: v.name, color: v.color });
  // Sans le droit « gérer les leads » : lecture seule
  if (labels.error) return <CrmLabelTags labels={value} />;
  return (
    <Select
      mode="multiple"
      style={{ width: '100%' }}
      placeholder={labels.data?.items.length ? 'Ajouter une étiquette' : 'Créez des étiquettes dans Contenus > Tags'}
      value={value.map((v) => v.id)}
      loading={save.isPending || labels.isPending}
      onChange={(ids: string[]) => save.mutate(ids)}
      options={options}
      optionFilterProp="label"
      data-testid="crm-labels"
      tagRender={(p) => {
        const o = options.find((x) => x.value === p.value);
        return (
          <Tag color={o ? CRM_COLORS[o.color].antd : undefined} closable={p.closable} onClose={p.onClose} style={{ marginInlineEnd: 4 }}>
            {o?.label ?? String(p.value)}
          </Tag>
        );
      }}
    />
  );
}

export function CrmLabelTags({ labels }: { labels?: CrmLabelChip[] }) {
  return <>{(labels ?? []).map((l) => <Tag key={l.id} color={CRM_COLORS[l.color]?.antd}>{l.name}</Tag>)}</>;
}
