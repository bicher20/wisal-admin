import { redirect } from 'next/navigation';

/** Liens des notifications et emails de l'API (/chat/<id>) → messagerie avec la conversation ouverte. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/chat?conversation=${encodeURIComponent(id)}`);
}
