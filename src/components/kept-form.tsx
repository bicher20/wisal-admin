'use client';

import { Alert, Button, type FormInstance } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { saved } from '@/lib/hooks';

type Path = string[];
const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && Object.getPrototypeOf(v) === Object.prototype;
const at = (o: unknown, path: Path): unknown => path.reduce<unknown>((x, k) => (isPlain(x) ? x[k] : undefined), o);
/** Vide, null et absent sont la même chose pour un champ. */
const norm = (v: unknown) => JSON.stringify(v === '' || v === null ? undefined : v) ?? '';
const same = (a: unknown, b: unknown) => norm(a) === norm(b);

/** Chemins de tous les champs de l'un ou l'autre objet (une liste compte pour un seul champ). */
function leaves(a: unknown, b: unknown, path: Path = []): Path[] {
  if (!isPlain(a) && !isPlain(b)) return [path];
  const keys = new Set([...Object.keys(isPlain(a) ? a : {}), ...Object.keys(isPlain(b) ? b : {})]);
  return [...keys].flatMap((k) => leaves(at(a, [k]), at(b, [k]), [...path, k]));
}

type Kept = { path: Path; value: unknown; label?: string };

/** Libellé affiché du champ, lu à l'écran (identifiant Ant Design : chemin du champ, précédé du nom du formulaire). */
function labelOf(path: Path): string | undefined {
  const id = path.join('_');
  const field = [...document.querySelectorAll('form [id]')].find((e) => e.id === id || e.id.endsWith(`_${id}`));
  return field?.closest('.ant-form-item')?.querySelector('label')?.textContent?.replace(/\s*\(facultatif\)\s*$/i, '').trim() || undefined;
}

const short = (v: unknown) => {
  const s = v === undefined || v === null || v === '' ? 'vide' : typeof v === 'boolean' ? (v ? 'oui' : 'non') : typeof v === 'object' ? null : String(v);
  return s && (s.length > 120 ? `${s.slice(0, 120)}…` : s);
};

/**
 * Formulaire d'une fiche rechargée pendant la saisie (photo ajoutée, statut changé, collègue…) : un champ que la personne
 * n'a pas touché suit la version enregistrée, un champ en cours de saisie est gardé. Si les deux ont changé, `notice` le dit,
 * avec la valeur enregistrée, et propose de la reprendre.
 *
 * `id` : fiche affichée (une autre fiche remplace tout). `labels` : nom d'un champ dont le libellé n'est pas à l'écran (liste).
 */
export function useKeptForm<V>(typedForm: FormInstance<V>, id: string, values: object | undefined, labels: Record<string, string> = {}) {
  const form = typedForm as unknown as FormInstance;
  const last = useRef<{ id: string; values: unknown } | null>(null);
  const [kept, setKept] = useState<Kept[]>([]);
  const json = values && JSON.stringify(values);
  useEffect(() => {
    if (!json) return;
    const next: unknown = JSON.parse(json);
    const prev = last.current;
    last.current = { id, values: next };
    if (!prev || prev.id !== id) {
      form.resetFields();
      form.setFieldsValue(next as Record<string, unknown>);
      setKept([]);
      return;
    }
    const now = form.getFieldsValue(true);
    const clashes: Kept[] = [];
    for (const path of leaves(prev.values, next)) {
      const value = at(next, path);
      if (same(at(prev.values, path), value)) continue;
      const typed = at(now, path);
      if (same(typed, at(prev.values, path)) || same(typed, value)) form.setFieldValue(path, value);
      else clashes.push({ path, value, label: labelOf(path) });
    }
    const key = (p: Path) => p.join('.');
    setKept((old) => [...old.filter((o) => !clashes.some((c) => key(c.path) === key(o.path))), ...clashes]);
  }, [form, id, json]);

  /** Reprend la version enregistrée partout : l'action demandée (texte par défaut, ancienne version) remplace la saisie. */
  const replace = () => {
    if (last.current) for (const path of leaves(form.getFieldsValue(true), last.current.values)) form.setFieldValue(path, at(last.current.values, path));
    setKept([]);
  };
  /** Enregistrement : ce qui est parti devient la référence ; ce qui est tapé pendant l'envoi reste une saisie en cours. */
  const save = async (write: Promise<unknown>): Promise<boolean> => {
    const sent: unknown = JSON.parse(JSON.stringify(form.getFieldsValue(true)));
    const ok = await saved(write);
    if (ok) {
      last.current = { id, values: sent };
      setKept([]);
    }
    return ok;
  };
  const notice = kept.length > 0 && (
    <Alert
      type="warning"
      showIcon
      style={{ marginBottom: 16 }}
      data-testid="saisie-gardee"
      title="Fiche modifiée ailleurs pendant votre saisie : votre texte est gardé"
      description={
        <>
          <ul style={{ margin: 0, paddingInlineStart: 18 }}>
            {kept.map(({ path, value, label }) => {
              const text = short(value);
              return (
                <li key={path.join('.')}>
                  {label ?? labels[path[0]!] ?? 'Un champ'}
                  {text ? ` — version enregistrée : ${text}` : ''}
                </li>
              );
            })}
          </ul>
          Si vous enregistrez, vos valeurs remplacent celles-ci.
        </>
      }
      action={
        <Button
          size="small"
          onClick={() => {
            for (const k of kept) form.setFieldValue(k.path, k.value);
            setKept([]);
          }}
        >
          Prendre la version enregistrée
        </Button>
      }
    />
  );
  return { notice, save, replace };
}
