'use client';

import { Alert } from 'antd';
import Link from 'next/link';

/**
 * Catégories des catalogues (Équipement, Fournitures, Actualités) : depuis #50 ce sont des listes de l'écran « Catégories »
 * (taxonomie commune). Cet écran reste un raccourci ; fusion, archivage, traduction et SEO se font dans « Catégories ».
 */
export function TaxonomyNotice({ scheme }: { scheme: 'equip.category' | 'supply.category' | 'media.category' }) {
  return (
    <Alert
      type="info"
      showIcon
      style={{ marginBottom: 16 }}
      title="Ces catégories font partie des listes communes du site."
      description={
        <>
          Pour les fusionner (avec redirection de l’ancienne adresse), les archiver, les traduire ou régler leur référencement : <Link href={`/cms/categories?liste=${scheme}`}>Contenus &gt; Catégories</Link>.
        </>
      }
    />
  );
}
