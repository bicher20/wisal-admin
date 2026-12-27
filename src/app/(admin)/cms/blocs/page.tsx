'use client';

import { PageContainer } from '@/components/page-container';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Col, Row, Space, Tag, Typography } from 'antd';
import Link from 'next/link';
import { CMS_STATUS, type CmsPageRow } from '@/components/cms/types';
import { QueryState } from '@/components/query-state';
import { api } from '@/lib/api';
import { env } from '@/lib/env';
import { fmtDateTime } from '@/lib/format';

/** Pages composées de blocs : l'accueil et les pages d'accueil de rubrique branchées sur le CMS. */
const BLOCK_PAGES: { slug: string; name: string; path: string; text: string }[] = [
  { slug: 'accueil', name: 'Accueil', path: '/', text: 'Bandeau avec recherche et tuiles, dernières annonces, grille des rubriques ; ajoutez chiffres, témoignages, FAQ, logos, appels à l’action.' },
  { slug: 'qui-sommes-nous', name: 'Qui sommes-nous', path: '/qui-sommes-nous', text: 'Rôle de Wisal, mise en relation, vérifications. L’équipe, les partenaires et les chiffres se remplissent dans Libellés et listes ; vides, ils ne s’affichent pas.' },
  { slug: 'rubrique-finance', name: 'Financement', path: '/finance', text: 'Introduction, étapes, FAQ (balisée pour Google), mention ; le bloc « Contenu de la rubrique » place les simulateurs.' },
  { slug: 'rubrique-candidats', name: 'Espace candidats', path: '/candidats', text: 'Introduction, étapes (icône selon la position), mention de confidentialité, phrase pour les recruteurs ; le bloc « Contenu de la rubrique » place les deux entrées emploi / stage.' },
  { slug: 'rubrique-design', name: 'Aménagement', path: '/design', text: 'Bandeau (bouton de demande, lien vers l’annuaire, garanties à droite), étapes, appel aux professionnels ; le bloc « Contenu de la rubrique » place l’annuaire et les inspirations.' },
  { slug: 'rubrique-build', name: 'Travaux', path: '/build', text: 'Bandeau (bouton de demande, lien vers l’annuaire, garanties à droite), étapes, appel aux entreprises ; le bloc « Contenu de la rubrique » place l’annuaire et les inspirations.' },
];

export default function BlockPages() {
  const q = useQuery({ queryKey: ['cms-pages', 'page'], queryFn: async () => (await api<{ items: CmsPageRow[] }>('/api/admin/cms/pages', { query: { type: 'page' } })).items });
  return (
    <PageContainer title="Pages et blocs" content="Composez ces pages avec des blocs (ajout, ordre, textes) ; « Enregistrer le brouillon » ne change pas le site, « Publier » l’applique ; « Aperçu » montre le résultat. Les autres textes du site sont dans Libellés et listes.">
      <QueryState isPending={q.isPending} error={q.error}>
        <Row gutter={[16, 16]}>
          {BLOCK_PAGES.map((bp) => {
            const p = q.data?.find((x) => x.slug === bp.slug);
            return (
              <Col key={bp.slug} xs={24} md={12}>
                <Card
                  title={bp.name}
                  extra={p ? <Tag color={CMS_STATUS[p.status]?.color}>{CMS_STATUS[p.status]?.label}</Tag> : <Tag>Contenu d’origine</Tag>}
                  actions={[
                    p ? (
                      <Link key="e" href={`/cms/pages/${p.id}`}>Modifier les blocs</Link>
                    ) : (
                      <Typography.Text key="e" type="secondary">Page absente : le site affiche son contenu d’origine</Typography.Text>
                    ),
                    <Button key="v" type="link" href={`${env.NEXT_PUBLIC_SITE_URL}${bp.path}`} target="_blank">
                      Voir sur le site
                    </Button>,
                  ]}
                >
                  <Space orientation="vertical">
                    <Typography.Text>{bp.text}</Typography.Text>
                    {p && <Typography.Text type="secondary">Version {p.version} · modifiée le {fmtDateTime(p.updatedAt)}</Typography.Text>}
                  </Space>
                </Card>
              </Col>
            );
          })}
        </Row>
        <Alert
          style={{ marginTop: 16 }}
          type="info"
          showIcon
          title="Espace candidats, Aménagement, Travaux, paiement, pied de page : leurs textes se modifient dans Contenus > Libellés et listes (groupe « Textes des pages de rubrique »)."
        />
      </QueryState>
    </PageContainer>
  );
}
