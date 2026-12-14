import { staticLesson } from '@/lib/demo';
import { boardSvg, richestBoard } from '@/lib/board/snapshot';
import { store } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

/** The library card picture: the richest moment of the lesson's own board, as an SVG. ?t=dark|light. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const theme = new URL(req.url).searchParams.get('t') === 'light' ? 'light' : 'dark';
  const none = () => new Response(null, { status: 404, headers: { 'cache-control': 'public, max-age=3600, s-maxage=3600' } });
  try {
    let steps = staticLesson(id)?.steps;
    if (!steps) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return none();
      const l = await store.getLesson(id);
      if (!l || l.status !== 'complete' || l.hidden) return none(); // only library lessons
      steps = await store.allSteps(id);
    }
    const els = richestBoard(steps || []);
    if (!els) return none();
    return new Response(boardSvg(els, theme), {
      headers: {
        'content-type': 'image/svg+xml; charset=utf-8',
        'cache-control': 'public, max-age=86400, s-maxage=2592000, stale-while-revalidate=2592000',
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (e) {
    console.error('[chalk] cover', e);
    return none();
  }
}
