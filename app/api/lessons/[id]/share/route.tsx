import { ImageResponse } from 'next/og';
import { staticLesson } from '@/lib/demo';
import { boardSvg, richestBoard } from '@/lib/board/snapshot';
import { store } from '@/lib/server/store';
import { caveatBold } from '@/lib/server/og/caveat';

export const dynamic = 'force-dynamic';


/** The picture a shared lesson link shows (WhatsApp etc.): the lesson's own board drawing, its topic, and the Chalk name.
 *  Private, hidden or unfinished lessons get the plain Chalk card instead, so a share never leaks what someone asked. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const plain = () => new Response(null, { status: 302, headers: { location: '/opengraph-image.png', 'cache-control': 'public, max-age=300' } });
  try {
    let title = '';
    let steps = staticLesson(id)?.steps;
    if (steps) title = id === 'demo' ? "Thevenin's theorem" : 'How Chalk works';
    else {
      const l = await store.getLesson(id);
      if (!l || l.status !== 'complete' || l.hidden) return plain();
      title = (l.title || l.query || '').trim();
      steps = await store.allSteps(l.id);
    }
    if (!title) return plain();
    const els = richestBoard(steps || []);
    const art = els ? 'data:image/svg+xml;base64,' + Buffer.from(boardSvg(els, 'dark')).toString('base64') : null;
    const size = title.length > 60 ? 62 : title.length > 36 ? 82 : title.length > 18 ? 104 : 124;
    const fam = 'Caveat';
    return new ImageResponse(
      (
        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', background: '#0c0d0e', fontFamily: fam, color: '#efefef' }}>
          <div style={{ display: 'flex', flexDirection: 'column', width: art ? 520 : 1000, marginLeft: art ? 90 : 100 }}>
            <div style={{ display: 'flex', fontSize: 76, fontWeight: 700, lineHeight: 1, color: '#bdbdbd' }}>chalk</div>
            <div style={{ display: 'flex', fontSize: size, lineHeight: 1, marginTop: 14, color: '#efefef' }}>{title.length > 90 ? title.slice(0, 88) + '…' : title}</div>
          </div>
          {art ? (
            <div style={{ display: 'flex', width: 506, height: 394, background: '#17181a', borderRadius: 36, padding: 14, marginLeft: 4 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={art} width={478} height={366} style={{ objectFit: 'contain' }} alt="" />
            </div>
          ) : null}
        </div>
      ),
      { width: 1200, height: 630, fonts: [{ name: fam, data: caveatBold(), weight: 700, style: 'normal' }], headers: { 'cache-control': 'public, max-age=3600, s-maxage=2592000, stale-while-revalidate=2592000' } },
    );
  } catch (e) {
    console.error('[chalk] share image', e);
    return plain();
  }
}
