'use client';

import { ProForm, type ProFormProps } from '@ant-design/pro-components';
import { useQueryClient } from '@tanstack/react-query';
import { Form } from 'antd';
import { useState } from 'react';
import { useKeptForm, type OntoFresh } from '@/components/kept-form';
import { api, ApiError } from '@/lib/api';
import { NOTHING } from '@/lib/changes';
import { same } from '@/lib/fields';
import { inOrder, loaded, useAction } from '@/lib/hooks';

export type Settings = Record<string, unknown>;
type Values = Record<string, unknown>;

type Props = Omit<ProFormProps, 'form' | 'name' | 'initialValues' | 'onFinish' | 'submitter'> & {
  /** Nom unique du formulaire sur l'écran. */
  name: string;
  s: Settings;
  /** Réglages → champs du formulaire, et l'inverse : { clé du réglage: valeur complète }. */
  toForm: (s: Settings) => Values;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- champs propres à chaque réglage, validés par l'API
  toEntries: (v: any, s: Settings) => Record<string, unknown>;
  success?: string;
  /** Nom d'un champ qui est une liste (sans libellé à l'écran). */
  labels?: Record<string, string>;
};

/**
 * Formulaire d'un ou plusieurs réglages. L'API remplace chaque réglage en entier : il est relu juste avant l'envoi, et seuls les
 * champs changés ici sont posés dessus. Le travail d'un collègue sur les autres champs reste ; le même champ changé des deux
 * côtés est nommé et rien ne part. Une requête par clé, seulement pour celles qui changent.
 */
export function SettingForm({ name, s, toForm, toEntries, success = 'Paramètres enregistrés', labels, children, ...rest }: Props) {
  const qc = useQueryClient();
  const [form] = Form.useForm();
  const values = toForm(s);
  // Valeurs du premier affichage ; ensuite, useKeptForm tient le formulaire à jour
  const [first] = useState(values);
  const kept = useKeptForm(form, name, values, labels);
  const save = useAction(
    async ({ onto, typed }: { onto: OntoFresh; typed: Values }) => {
      const now = await api<Settings>('/api/admin/settings');
      // Réglage absent de la réponse : rien ne part, des valeurs vides écraseraient les siennes
      for (const key of Object.keys(toEntries(values, s))) loaded(now[key]);
      const merged = onto(toForm(now), () => qc.setQueryData(['settings'], now));
      if (!merged) return null;
      const before = toEntries(toForm(now), now);
      const changed = Object.entries(toEntries(merged, now)).filter(([key, value]) => !same(value, before[key]));
      if (!changed.length) {
        // Jour fermé par un collègue pendant que j'en change l'heure : ma saisie ne compte plus, ce n'est pas « rien à enregistrer »
        qc.setQueryData(['settings'], now);
        // Même valeur saisie des deux côtés, ou saisie sans portée : rien à enregistrer
        if (same(merged, toForm(now)) || same(toEntries(typed, s), toEntries(toForm(s), s))) return null;
        throw new ApiError(409, 'CHANGED_ELSEWHERE', 'Rien n’a été enregistré : quelqu’un d’autre a modifié ce réglage depuis l’ouverture, et votre changement n’a plus d’effet. Sa version est maintenant affichée.');
      }
      await inOrder(changed.map(([key, value]) => () => api(`/api/admin/settings/${key}`, { method: 'PUT', body: { value } })));
      return changed.length;
    },
    { success: (n) => (n === null ? NOTHING : success), invalidate: [['settings']] },
  );
  return (
    <>
      {kept.notice()}
      <ProForm {...rest} form={form} name={name} initialValues={first} submitter={{ searchConfig: { submitText: 'Enregistrer' }, resetButtonProps: false }} onFinish={() => kept.save(save.mutateAsync({ onto: kept.edit(), typed: form.getFieldsValue(true) as Values }))}>
        {children}
      </ProForm>
    </>
  );
}
