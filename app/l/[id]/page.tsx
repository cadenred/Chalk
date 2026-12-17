import type { Metadata } from 'next';
import { PlayerScreen } from '@/components/PlayerScreen';
import { staticLesson } from '@/lib/demo';
import { store } from '@/lib/server/store';
import { plainQuery } from '@/lib/solve';

const SITE_DESC = 'Ask anything. Watch the answer drawn on a board while it talks you through it, step by step. Tap any part to ask about it.';

/** Shared links: the lesson's own topic and drawing on the preview card (public finished lessons and learners' own copies; the rest keep the plain Creide card). */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  try {
    let title = '';
    if (staticLesson(id)) title = id === 'demo' ? "Thevenin's theorem" : 'How Creide works';
    else {
      const l = await store.getLesson(id);
      if (l && l.status === 'complete' && (!l.hidden || l.hidden_reason === 'personal')) title = (l.title || plainQuery(l.query || '')).trim();
    }
    if (!title) return {};
    const img = [{ url: `/api/lessons/${encodeURIComponent(id)}/share`, width: 1200, height: 630, alt: 'Creide' }];
    // Only the picture is the lesson's own; the title and description stay the site's normal Creide ones.
    return {
      openGraph: { title: 'Creide', description: SITE_DESC, siteName: 'Creide', type: 'website', images: img },
      twitter: { card: 'summary_large_image', title: 'Creide', description: SITE_DESC, images: img },
    };
  } catch { return {}; }
}


export default async function LessonPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ live?: string; step?: string; r?: string; at?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const step = Math.max(0, parseInt(sp.step || '0', 10) || 0);
  return <PlayerScreen key={`${id}:${sp.r || ''}`} id={id} live={sp.live === '1'} startAt={step} startFrac={Math.min(0.95, Math.max(0, parseFloat(sp.at || '0') || 0))} />;
}
