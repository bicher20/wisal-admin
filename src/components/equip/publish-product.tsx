'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Space } from 'antd';
import { useState } from 'react';
import { QueryState } from '@/components/query-state';
import { ChangedNotice } from '@/components/review-photos';
import { api, ApiError } from '@/lib/api';
import { apiWithVersion } from '@/lib/api-version';
import { differences } from '@/lib/changes';
import { useAction } from '@/lib/hooks';
import type { AdminProduct } from './product-form';
import { LABELS, ProductSheet, withAllImages, type Detail } from './product-sheet';

/** Publication d'un produit Wisal : tout ce que le site affichera est montré, relu juste avant l'envoi, et comparé. */
export function PublishProduct({ p, onDone }: { p: AdminProduct; onDone: () => void }) {
  const qc = useQueryClient();
  const key = ['equip-product', p.slug];
  const read = () => api<Detail>(`/api/equip/products/${p.slug}`).then(withAllImages);
  const q = useQuery({ queryKey: key, staleTime: 0, gcTime: 0, retry: false, queryFn: read });
  const [changed, setChanged] = useState<string[]>([]);
  const publish = useAction(
    async (seen: Detail) => {
      const now = await read();
      const names = differences(seen, now, LABELS);
      if (names.length || seen.updatedAt !== now.updatedAt) {
        setChanged(names.length ? names : ['une information non affichée ici']);
        qc.setQueryData(key, now);
        throw new ApiError(409, 'CHANGED_SINCE', 'Ce produit a changé depuis son affichage : relisez-le, puis publiez.');
      }
      return apiWithVersion(`/api/admin/equip/products/${p.id}/status`, { body: { status: 'published' } }, { updatedAt: seen.updatedAt });
    },
    {
      success: 'Produit publié',
      onSuccess: onDone,
      onError: (e) => {
        // Changé dans l'instant : la nouvelle version s'affiche
        if (e instanceof ApiError && e.code === 'PRODUCT_CHANGED') void q.refetch().then(() => setChanged(['une information, dans l’instant']));
      },
    },
  );
  return (
    <QueryState isPending={q.isPending} error={q.error}>
      <Space orientation="vertical" size="large" style={{ width: '100%' }}>
        <ChangedNotice labels={changed} />
        <ProductSheet p={p} d={q.data} of="du produit" onImages={() => void q.refetch()} />
        <Button type="primary" block disabled={!q.data} loading={publish.isPending} onClick={() => q.data && publish.mutate(q.data)} data-testid="publier-produit">
          Publier sur le site
        </Button>
      </Space>
    </QueryState>
  );
}
