'use client';

import { ProForm, ProFormList, ProFormSelect, ProFormSwitch, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { Alert, Card, Typography } from 'antd';
import { CABINET_KINDS } from '@/lib/labels';
import { SettingForm, type Settings } from './setting-form';

type Point = { title?: string; description?: string; authority?: string; url?: string; verifiedAt?: string; kinds?: string[]; published?: boolean };
type Demarches = { published: boolean; reviewedBy: string; items: Point[] };
const lu = (s: Settings) => s['projects.formalities'] as Demarches;
const texte = (v: unknown) => String(v ?? '').trim();

/**
 * Étape « Démarches et autorisations » des projets de cabinet. Non publiée au départ : tant qu'elle ne l'est pas, le client lit que la liste est
 * en cours de validation. L'API refuse de publier un point sans organisme, lien officiel et date de vérification, ou une liste sans relecteur.
 */
export function DemarchesTab({ s }: { s: Settings }) {
  const enLigne = lu(s).published;
  return (
    <Card title="Démarches et autorisations d’un projet de cabinet">
      <Typography.Paragraph type="secondary">
        Points montrés dans l’étape « Démarches et autorisations » d’un projet de cabinet. Faites relire la liste par un professionnel compétent au Maroc avant de la publier.
      </Typography.Paragraph>
      <Alert
        type={enLigne ? 'success' : 'info'}
        showIcon
        style={{ marginBottom: 16 }}
        title={enLigne ? 'Liste publiée : les clients voient les points publiés qui concernent leur type de projet.' : 'Liste non publiée : les clients lisent qu’elle est en cours de validation, et peuvent quand même suivre l’étape.'}
      />
      <SettingForm
        name="demarches"
        s={s}
        toForm={(x) => ({ ...lu(x) })}
        toEntries={(v: Partial<Demarches>) => ({
          'projects.formalities': {
            published: !!v.published,
            reviewedBy: texte(v.reviewedBy),
            items: (v.items ?? []).map((i) => ({ title: texte(i.title), description: texte(i.description), authority: texte(i.authority), url: texte(i.url), verifiedAt: texte(i.verifiedAt), kinds: i.kinds ?? [], published: !!i.published })),
          },
        })}
        labels={{ items: 'Points de la liste' }}
      >
        <ProFormList name="items" creatorButtonProps={{ creatorButtonText: 'Ajouter un point' }} creatorRecord={{ kinds: [], published: false }} copyIconProps={false}>
          <ProFormText name="title" label="Point à vérifier" rules={[{ required: true, min: 3, max: 160 }]} />
          <ProFormTextArea name="description" label="Explication (phrases courtes)" fieldProps={{ maxLength: 600, rows: 2 }} />
          <ProForm.Group>
            <ProFormText name="authority" label="Organisme" width="md" rules={[{ max: 160 }]} />
            <ProFormText name="url" label="Lien officiel" width="md" placeholder="https://…" rules={[{ pattern: /^https:\/\/\S+$/, message: 'Adresse complète, qui commence par https://' }, { max: 300 }]} />
            <ProFormText name="verifiedAt" label="Vérifié le (année-mois-jour)" width="sm" placeholder="2027-01-15" rules={[{ pattern: /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, message: 'Exemple : 2027-01-15' }]} />
          </ProForm.Group>
          <ProForm.Group>
            <ProFormSelect name="kinds" label="Types de projet concernés" width="lg" mode="multiple" options={Object.entries(CABINET_KINDS).map(([value, label]) => ({ value, label }))} />
            <ProFormSwitch name="published" label="Point publié" />
          </ProForm.Group>
        </ProFormList>
        <ProFormText name="reviewedBy" label="Liste validée par (nom et qualité, jamais montrés au client)" width="lg" rules={[{ max: 160 }]} />
        <ProFormSwitch name="published" label="Publier la liste" />
      </SettingForm>
    </Card>
  );
}
