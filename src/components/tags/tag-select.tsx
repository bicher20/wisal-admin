'use client';

import { Space, Tag, Typography } from 'antd';
import { Select } from '@/components/select';
import { useMemo, useState } from 'react';
import { FACET_COLORS, useTagOptions, type TagTarget } from './api';

type Props = {
  /** Type de contenu : seules les facettes autorisées sont proposées. */
  target: TagTarget;
  value?: string[];
  onChange?: (v: string[]) => void;
  /** Équipe : un libellé inconnu est accepté et créé à l'enregistrement par l'API. */
  allowCreate?: boolean;
  max?: number;
  /** Libellés des valeurs déjà enregistrées (ex. `tagItems` renvoyés par l'API). */
  known?: { slug: string; label: string; facet: string }[];
  placeholder?: string;
  id?: string;
  'data-testid'?: string;
};

/**
 * Sélecteur de tags communs (utilisable dans tout formulaire antd / ProForm via `name`).
 * Valeur = slugs (ou nouveaux libellés si `allowCreate`). Recherche sans accents côté API.
 */
export function TagSelect({ target, value, onChange, allowCreate = false, max = 10, known = [], placeholder, id, ...rest }: Props) {
  const [q, setQ] = useState('');
  const opts = useTagOptions(target, q);
  const knownRef = known;
  const options = useMemo(() => {
    const items = opts.data?.items ?? [];
    const known = new Set(items.map((i) => i.slug));
    const knownList = knownRef;
    // Valeurs déjà choisies absentes de la page de résultats : gardées lisibles
    const extra = (value ?? [])
      .filter((v) => !known.has(v))
      .map((v) => {
        const k = knownList.find((x) => x.slug === v);
        return { value: v, label: k?.label ?? v, title: k?.label ?? v, facet: k?.facet };
      });
    return [
      ...items.map((t) => ({
        value: t.slug,
        label: (
          <Space size={6}>
            <span>{t.label}</span>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {t.facetLabel}
            </Typography.Text>
          </Space>
        ),
        title: t.label,
        facet: t.facet,
      })),
      ...extra,
    ];
  }, [opts.data, value, knownRef]);
  return (
    <Select
      id={id}
      data-testid={rest['data-testid']}
      mode={allowCreate ? 'tags' : 'multiple'}
      value={value}
      onChange={(v: string[]) => onChange?.(v.slice(0, max))}
      onSearch={setQ}
      filterOption={false}
      loading={opts.isFetching}
      options={options}
      optionLabelProp="title"
      maxCount={max}
      placeholder={placeholder ?? (allowCreate ? 'Rechercher ou saisir un nouveau tag' : 'Rechercher dans la liste')}
      notFoundContent={opts.isFetching ? 'Recherche…' : allowCreate ? 'Entrée pour créer ce tag' : 'Aucun tag'}
      tagRender={(p) => {
        const o = options.find((x) => x.value === p.value) as { facet?: keyof typeof FACET_COLORS; title?: string } | undefined;
        return (
          <Tag color={o?.facet ? FACET_COLORS[o.facet] : undefined} closable={p.closable} onClose={p.onClose} style={{ marginInlineEnd: 4 }}>
            {o?.title ?? String(p.value)}
          </Tag>
        );
      }}
      tokenSeparators={allowCreate ? [','] : undefined}
      style={{ width: '100%' }}
    />
  );
}
