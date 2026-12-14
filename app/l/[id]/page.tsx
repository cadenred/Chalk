import { PlayerScreen } from '@/components/PlayerScreen';

export default async function LessonPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ live?: string; step?: string; r?: string; at?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const step = Math.max(0, parseInt(sp.step || '0', 10) || 0);
  return <PlayerScreen key={`${id}:${sp.r || ''}`} id={id} live={sp.live === '1'} startAt={step} startFrac={Math.min(0.95, Math.max(0, parseFloat(sp.at || '0') || 0))} />;
}
