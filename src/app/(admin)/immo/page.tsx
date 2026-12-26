'use client';

import { PageContainer } from '@/components/page-container';
import { Tabs } from 'antd';
import { ContentListings } from '@/components/content/content-listings';
import { ListingsModeration } from '@/components/rubrics/listings-moderation';

/** Immobilier : toutes les annonces (création au nom d'un annonceur, modification, publication, corbeille) et file de modération. */
export default function ImmoAdmin() {
  return (
    <PageContainer title="Immobilier">
      <Tabs
        destroyOnHidden
        items={[
          { key: 'annonces', label: 'Annonces', children: <ContentListings rubric="immo" /> },
          { key: 'moderation', label: 'À modérer', children: <ListingsModeration embedded fixedRubric="immo" /> },
        ]}
      />
    </PageContainer>
  );
}
