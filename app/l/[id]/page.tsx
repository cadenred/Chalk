import { PlayerScreen } from '@/components/PlayerScreen';

export default async function LessonPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ live?: string; step?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const step = Math.max(0, parseInt(sp.step || '0', 10) || 0);
  return <PlayerScreen key={id} id={id} live={sp.live === '1'} startAt={step} />;
}
