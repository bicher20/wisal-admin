'use client';

import { Select as Base, type SelectProps } from 'antd';

type Option = NonNullable<SelectProps['options']>[number];

/**
 * Liste d'Ant Design, à utiliser à la place de l'original. Hors d'un champ de formulaire (filtre d'un tableau), aucun libellé ne la nomme :
 * un lecteur d'écran lit alors `aria-label`, ou à défaut le texte d'exemple. Dans un formulaire (`id` reçu), le libellé du champ suffit.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- valeur par défaut d'Ant Design, pour les mêmes types que l'original
export function Select<V = any, O extends Option = Option>({ 'aria-label': label, ...props }: SelectProps<V, O>) {
  return <Base<V, O> {...props} aria-label={label ?? (!props.id && typeof props.placeholder === 'string' ? props.placeholder : undefined)} />;
}
