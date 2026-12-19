'use client';

import Link from '@tiptap/extension-link';
import { EditorContent, Extension, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Button, Space, Tooltip } from 'antd';
import { useEffect } from 'react';

/** E-mails : paragraphe « note » (petit texte gris dans l'e-mail), conservé par l'éditeur et par l'API. */
const NoteParagraph = Extension.create({
  name: 'noteParagraph',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph'],
        attributes: {
          class: {
            default: null,
            parseHTML: (el) => (el.getAttribute('class') === 'note' ? 'note' : null),
            renderHTML: (attrs: { class?: string | null }) => (attrs.class ? { class: attrs.class } : {}),
          },
        },
      },
    ];
  },
});

/**
 * Éditeur de texte riche (Tiptap) limité aux balises acceptées par l'API :
 * titres H2-H4, gras, italique, listes, citation, liens, séparateur. Le HTML est nettoyé côté API.
 * Variante `email` : grand titre (H1), titres H2-H3 et note discrète, comme les e-mails par défaut.
 */
export function RichText({ value, onChange, placeholder, variant = 'page' }: { value?: string; onChange?: (html: string) => void; placeholder?: string; variant?: 'page' | 'email' }) {
  const email = variant === 'email';
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: email ? [1, 2, 3] : [2, 3, 4] }, link: false }),
      Link.configure({ openOnClick: false, autolink: true, protocols: ['https', 'mailto', 'tel'] }),
      ...(email ? [NoteParagraph] : []),
    ],
    content: value ?? '',
    editorProps: { attributes: { 'aria-label': placeholder ?? 'Texte', class: 'tiptap-content' } },
    onUpdate: ({ editor: e }) => onChange?.(e.getHTML()),
  });
  useEffect(() => {
    if (editor && value !== undefined && value !== editor.getHTML()) editor.commands.setContent(value, { emitUpdate: false });
  }, [value, editor]);
  if (!editor) return <div className="tiptap-editor" />;
  const btn = (label: string, title: string, active: boolean, run: () => void) => (
    <Tooltip title={title} key={title}>
      <Button size="small" type={active ? 'primary' : 'default'} onClick={run} aria-pressed={active}>
        {label}
      </Button>
    </Tooltip>
  );
  return (
    <div>
      <Space wrap size={4} style={{ marginBottom: 6 }}>
        {email && btn('H1', 'Grand titre', editor.isActive('heading', { level: 1 }), () => editor.chain().focus().toggleHeading({ level: 1 }).run())}
        {btn('H2', 'Titre de section', editor.isActive('heading', { level: 2 }), () => editor.chain().focus().toggleHeading({ level: 2 }).run())}
        {btn('H3', 'Sous-titre', editor.isActive('heading', { level: 3 }), () => editor.chain().focus().toggleHeading({ level: 3 }).run())}
        {btn('G', 'Gras', editor.isActive('bold'), () => editor.chain().focus().toggleBold().run())}
        {btn('I', 'Italique', editor.isActive('italic'), () => editor.chain().focus().toggleItalic().run())}
        {btn('• Liste', 'Liste à puces', editor.isActive('bulletList'), () => editor.chain().focus().toggleBulletList().run())}
        {btn('1. Liste', 'Liste numérotée', editor.isActive('orderedList'), () => editor.chain().focus().toggleOrderedList().run())}
        {btn('« »', 'Citation', editor.isActive('blockquote'), () => editor.chain().focus().toggleBlockquote().run())}
        {btn('Lien', 'Ajouter ou retirer un lien', editor.isActive('link'), () => {
          if (editor.isActive('link')) return editor.chain().focus().unsetLink().run();
          const url = window.prompt('Adresse du lien (https://… ou /page)');
          if (url) editor.chain().focus().setLink({ href: url }).run();
        })}
        {email &&
          btn('Note', 'Note discrète (petit texte gris)', editor.isActive('paragraph', { class: 'note' }), () =>
            editor.chain().focus().setParagraph().updateAttributes('paragraph', { class: editor.isActive('paragraph', { class: 'note' }) ? null : 'note' }).run(),
          )}
        {btn('—', 'Séparateur', false, () => editor.chain().focus().setHorizontalRule().run())}
      </Space>
      <div className="tiptap-editor">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
