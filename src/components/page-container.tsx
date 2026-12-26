'use client';

import { PageContainer as Base, type PageContainerProps } from '@ant-design/pro-components';

/** Page de ProComponents, dont le titre est le `h1` de l'écran (un simple `span` dans l'original). À utiliser à sa place. */
export function PageContainer({ title, ...props }: PageContainerProps) {
  const heading = title && (
    <h1 className="page-title" title={typeof title === 'string' ? title : undefined}>
      {title}
    </h1>
  );
  return <Base {...props} title={heading} />;
}
