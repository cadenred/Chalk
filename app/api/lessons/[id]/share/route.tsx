import { ImageResponse } from 'next/og';
import { staticLesson } from '@/lib/demo';
import { boardSvg, richestBoard, type SnapLabel } from '@/lib/board/snapshot';
import { store } from '@/lib/server/store';
import { caveatBold } from '@/lib/server/og/caveat';
import { plainQuery } from '@/lib/solve';

export const dynamic = 'force-dynamic';


/** The picture a shared lesson link shows (WhatsApp etc.): the lesson's own board drawing, its topic, and the Creide name.
 *  Private, hidden or unfinished lessons get the plain Creide card instead, so a share never leaks what someone asked. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const plain = () => new Response(null, { status: 302, headers: { location: '/opengraph-image.png', 'cache-control': 'public, max-age=300' } });
  try {
    let title = '';
    let steps = staticLesson(id)?.steps;
    if (steps) title = id === 'demo' ? "Thevenin's theorem" : 'How Creide works';
    else {
      const l = await store.getLesson(id);
      // a learner's own copy of a lesson is fine to share; mature-content, admin-hidden and thumbs-down lessons keep the plain card
      if (!l || l.status !== 'complete' || (l.hidden && l.hidden_reason !== 'personal')) return plain();
      title = (l.title || plainQuery(l.query || '')).trim();
      steps = await store.allSteps(l.id);
    }
    if (!title) return plain();
    const els = richestBoard(steps || []);
    const labels: SnapLabel[] = [];
    const svg = els ? boardSvg(els, 'dark', labels) : null;
    const art = svg ? 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64') : null;
    // where the drawing sits inside its 478x366 frame, so the words can be laid over it in Caveat
    const vb = svg ? /viewBox="([\d.\-]+) ([\d.\-]+) ([\d.\-]+) ([\d.\-]+)"/.exec(svg) : null;
    const [vx, vy, vw, vh] = vb ? vb.slice(1).map(Number) : [0, 0, 1, 1];
    const sc = Math.min(478 / vw, 366 / vh), ox = (478 - vw * sc) / 2, oy = (366 - vh * sc) / 2;
    const words = labels
      .filter((t) => t.text.trim() && t.x >= vx && t.x <= vx + vw && t.y >= vy && t.y <= vy + vh + 4)
      .slice(0, 40)
      .map((t) => {
        const s = t.text.replace(/_(\w+)/g, '$1').slice(0, 60); // "R_L" is drawn as R then a small L on the board; here just RL
        let fs = Math.max(11, Math.min(40, t.size * sc));
        const w = 400;
        const px = ox + (t.x - vx) * sc;
        const est = (f: number) => s.length * f * 0.46; // rough width of the words in Caveat
        // keep the words inside the frame: shrink a little, or leave them out
        const room = t.anchor === 'middle' ? 2 * Math.min(px, 478 - px) : t.anchor === 'end' ? px : 478 - px;
        if (est(fs) > room) fs = Math.floor(room / (s.length * 0.46));
        if (fs < 11) return null;
        const left = t.anchor === 'middle' ? px - w / 2 : t.anchor === 'end' ? px - w : px;
        return { s, fs, left, top: oy + (t.y - vy) * sc - fs * 0.85, fill: t.fill, align: t.anchor === 'middle' ? 'center' : t.anchor === 'end' ? 'right' : 'left', w };
      })
      .filter((t): t is NonNullable<typeof t> => !!t);
    const size = title.length > 60 ? 62 : title.length > 36 ? 82 : title.length > 18 ? 104 : 124;
    const fam = 'Caveat';
    return new ImageResponse(
      (
        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', background: '#0c0d0e', fontFamily: fam, color: '#efefef' }}>
          <div style={{ display: 'flex', flexDirection: 'column', width: art ? 520 : 1000, marginLeft: art ? 90 : 100 }}>
            <div style={{ display: 'flex', fontSize: 76, fontWeight: 700, lineHeight: 1, color: '#bdbdbd' }}>creide</div>
            <div style={{ display: 'flex', fontSize: size, lineHeight: 1, marginTop: 14, color: '#efefef' }}>{title.length > 90 ? title.slice(0, 88) + '…' : title}</div>
          </div>
          {art ? (
            <div style={{ display: 'flex', width: 506, height: 394, background: '#17181a', borderRadius: 36, padding: 14, marginLeft: 4 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <div style={{ display: 'flex', position: 'relative', width: 478, height: 366 }}>
                <img src={art!} width={478} height={366} style={{ objectFit: 'contain' }} alt="" />
                {words.map((t, i) => (
                  <div key={i} style={{ position: 'absolute', display: 'flex', left: t.left, top: t.top, width: t.w, fontSize: t.fs, lineHeight: 1, color: t.fill, justifyContent: t.align === 'center' ? 'center' : t.align === 'right' ? 'flex-end' : 'flex-start', whiteSpace: 'nowrap' }}>{t.s}</div>
                ))}
              </div>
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
