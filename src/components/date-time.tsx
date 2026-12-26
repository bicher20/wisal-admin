'use client';

import dayjsConfig from '@rc-component/picker/generate/dayjs';
import { DatePicker, Form, type FormItemProps } from 'antd';
import type { Dayjs } from 'dayjs';
import { useMemo } from 'react';
import { dayjs, horlogeMaroc, instantMaroc } from '@/lib/format';

/**
 * Champs de date et heure à l'heure du Maroc, à utiliser à la place de ceux d'Ant Design et de ProComponents, qui lisent et écrivent
 * l'heure du poste. La valeur du formulaire est l'instant, en ISO (« 2027-01-20T09:00:00.000Z ») : rien à convertir à l'envoi.
 * Une date sans heure n'a pas de fuseau : `ProFormDatePicker` lui convient.
 */
const FORMAT = 'DD/MM/YYYY HH:mm';
/** Dans le champ, une date est ce qu'affiche une horloge au Maroc (`horlogeMaroc`), jamais une date locale : ni « Maintenant », ni la frappe. */
const Picker = DatePicker.generatePicker<Dayjs>({
  ...dayjsConfig,
  getNow: () => horlogeMaroc(),
  getFixedDate: (texte) => dayjs.utc(texte),
  locale: {
    ...dayjsConfig.locale,
    parse: (_, texte, formats) => formats.map((f) => dayjs.utc(texte, f, true)).find((d) => d.isValid()) ?? null,
  },
});

type Commun = { id?: string; disabled?: boolean; style?: React.CSSProperties; disabledDate?: (horloge: Dayjs) => boolean };
/** Même objet tant que la valeur ne change pas : un nouvel affichage (liste arrivée entre-temps) effacerait la date en cours de choix. */
const useHorloge = (v?: string | null) => useMemo(() => (v ? horlogeMaroc(v) : null), [v]);

export function DateTimePicker({ value, onChange, ...props }: Commun & { value?: string | null; onChange?: (v: string | null) => void; placeholder?: string }) {
  return <Picker showTime format={FORMAT} {...props} value={useHorloge(value)} onChange={(d) => onChange?.(d ? instantMaroc(d) : null)} />;
}

function DateTimeRangePicker({ value, onChange, id, ...props }: Commun & { value?: [string, string] | null; onChange?: (v: [string, string] | null) => void }) {
  const debut = useHorloge(value?.[0]);
  const fin = useHorloge(value?.[1]);
  const periode = useMemo<[Dayjs | null, Dayjs | null]>(() => [debut, fin], [debut, fin]);
  return (
    <Picker.RangePicker
      showTime
      format={FORMAT}
      {...props}
      id={id ? { start: id, end: `${id}_fin` } : undefined}
      value={value ? periode : null}
      onChange={(d) => onChange?.(d?.[0] && d[1] ? [instantMaroc(d[0]), instantMaroc(d[1])] : null)}
    />
  );
}

type Champ = Pick<FormItemProps, 'name' | 'label' | 'rules' | 'dependencies' | 'tooltip'> & Pick<Commun, 'style'>;
export const ProFormDateTimePicker = ({ style, ...item }: Champ) => (
  <Form.Item {...item}>
    <DateTimePicker style={style} />
  </Form.Item>
);
export const ProFormDateTimeRangePicker = ({ style, ...item }: Champ) => (
  <Form.Item {...item}>
    <DateTimeRangePicker style={style} />
  </Form.Item>
);
