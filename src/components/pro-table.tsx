'use client';

import { ProTable as Base, type ActionType, type ParamsType, type ProTableProps } from '@ant-design/pro-components';
import { useEffect, useRef } from 'react';
import { onDoubt } from '@/lib/doubt';

/** Tableau de ProComponents, relu quand une écriture reste sans réponse sûre. À utiliser à la place de l'original. */
export function ProTable<T extends object, P extends ParamsType = ParamsType, V = 'text'>(props: ProTableProps<T, P, V>) {
  const own = useRef<ActionType>(null);
  const { request, actionRef = own } = props;
  const reads = !!request;
  useEffect(() => {
    if (!reads || typeof actionRef === 'function') return;
    return onDoubt(() => void (actionRef as React.RefObject<ActionType | null>).current?.reload());
  }, [reads, actionRef]);
  return <Base<T, P, V> {...props} actionRef={actionRef} />;
}
