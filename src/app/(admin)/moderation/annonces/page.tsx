'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { ListingsModeration } from '@/components/rubrics/listings-moderation';

/** Annonce demandée dans l'adresse (`?id=`, lien d'un signalement) : la clé rouvre la bonne fiche si le lien change. */
function Queue() {
  const id = useSearchParams().get('id') ?? undefined;
  return <ListingsModeration key={id ?? 'file'} openId={id} />;
}

/** File de modération des annonces (toutes rubriques). */
export default function ModerationListings() {
  return (
    <Suspense>
      <Queue />
    </Suspense>
  );
}
