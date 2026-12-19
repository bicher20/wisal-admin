import { Tag, Tooltip } from 'antd';

/** Étiquette « Exemple » : donnée chargée pour la démonstration (seed:demo), supprimable en un clic. */
/** `row` : ligne de tableau renvoyée par l'API (champ `isExample`). */
export function ExampleTag({ show, row }: { show?: boolean | null | undefined; row?: unknown }) {
  if (!show && !(row as { isExample?: unknown } | null | undefined)?.isExample) return null;
  return (
    <Tooltip title="Donnée d’exemple (démonstration) : supprimée avec toutes les autres depuis « Données d’exemple ».">
      <Tag data-example-tag="" style={{ marginInlineStart: 6 }}>
        Exemple
      </Tag>
    </Tooltip>
  );
}
