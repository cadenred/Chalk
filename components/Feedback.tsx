'use client';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { useApp } from '@/lib/client/app';
import { sendFeedback } from '@/lib/client/track';
import { RATE_REASONS, REPORT_REASONS } from '@/lib/feedback';

const TA: React.CSSProperties = { display: 'block', width: '100%', minHeight: 84, padding: '14px 18px', borderRadius: 22, border: 0, background: 'var(--panel2)', color: 'var(--ink)', font: 'inherit', fontSize: 16, lineHeight: 1.4, resize: 'none', marginTop: 10 };

export function FbText({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return <textarea style={TA} value={value} maxLength={1000} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} />;
}

function Chips({ options, picked, onToggle }: { options: readonly string[]; picked: string[]; onToggle: (o: string) => void }) {
  return (
    <div className="chips">
      {options.map((o) => <button key={o} type="button" aria-pressed={picked.includes(o)} className={picked.includes(o) ? 'chip' : 'chip ghost'} onClick={() => onToggle(o)}>{o}</button>)}
    </div>
  );
}
const toggle = (a: string[], o: string) => (a.includes(o) ? a.filter((x) => x !== o) : [...a, o]);

/** One-tap rating inside the lesson's end card. Thumbs down opens optional reasons and a note. */
export function RatePanel({ lesson, step }: { lesson: string; step: number | null }) {
  const { toast } = useApp();
  const [st, setSt] = useState<'ask' | 'why' | 'done'>('ask');
  const [why, setWhy] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  // Optimistic: the screen moves on the instant you tap; if the server says no, it goes back and a short note says so.
  const send = (up: boolean, extra?: boolean) => {
    const before = st;
    setSt(up || extra ? 'done' : 'why');
    sendFeedback({ kind: 'rating', lesson, step, up, ...(extra ? { reasons: why, body: text } : {}) }).then((err) => {
      if (err) { setSt(before); toast(err); }
    });
  };
  if (st === 'done') return <p className="small" style={{ marginTop: 14 }}>Thanks. That helps make the next lesson better.</p>;
  if (st === 'why') return (
    <div style={{ marginTop: 14, textAlign: 'left' }}>
      <p className="small">Thanks. What went wrong? (optional)</p>
      <Chips options={RATE_REASONS} picked={why} onToggle={(o) => setWhy(toggle(why, o))} />
      <FbText value={text} onChange={setText} placeholder="Anything else?" label="More detail" />
      <div className="row"><button className="btn" onClick={() => setSt('done')}>Skip</button><button className="btn pri" disabled={!why.length && !text.trim()} onClick={() => send(false, true)}>Send</button></div>
    </div>
  );
  return (
    <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <span className="small">How was this lesson?</span>
      <button className="round" aria-label="Good lesson" onClick={() => send(true)}><Icon name="thumbup" /></button>
      <button className="round" aria-label="Not good" onClick={() => send(false)}><Icon name="thumbdown" /></button>
    </div>
  );
}

/** "Report a problem" sheet, opened from the lesson's Outline. Tied to the lesson and the step on screen. */
export function ReportSheet({ lesson, step, onClose }: { lesson: string; step: number | null; onClose: () => void }) {
  const { toast } = useApp();
  const [why, setWhy] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  // Optimistic: the sheet closes and thanks you at once; only a failure interrupts.
  const send = () => {
    toast('Thanks. We’ll look at it.');
    onClose();
    sendFeedback({ kind: 'report', lesson, step, reasons: why, body: text }).then((err) => { if (err) toast('Your report didn’t send. Try again.'); });
  };
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet" role="dialog" aria-label="Report a problem">
        <div className="grab" />
        <h3>Report a problem</h3>
        <p className="muted">{step != null && step >= 0 ? `About step ${step + 1} of this lesson.` : 'About this lesson.'}</p>
        <Chips options={REPORT_REASONS} picked={why} onToggle={(o) => setWhy(toggle(why, o))} />
        <FbText value={text} onChange={setText} placeholder="What happened?" label="What happened" />
        <div className="row"><button className="btn" onClick={onClose}>Cancel</button><button className="btn pri" disabled={busy || (!why.length && !text.trim())} onClick={send}>{busy ? 'Sending…' : 'Send'}</button></div>
      </div>
    </>
  );
}

const FAIL_KEY = 'chalk_failq';
/** Inside a failed lesson's card, once a day: what were you trying to learn? */
export function FailAsk({ lesson, step }: { lesson: string; step: number | null }) {
  const { toast } = useApp();
  const [show, setShow] = useState(false);
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  useEffect(() => {
    const today = new Date().toDateString();
    try { if (localStorage.getItem(FAIL_KEY) !== today) { localStorage.setItem(FAIL_KEY, today); setShow(true); } } catch { /* private mode */ }
  }, []);
  if (!show) return null;
  if (sent) return <p className="small" style={{ marginTop: 10 }}>Thanks. We&rsquo;ll use that to fix it.</p>;
  return (
    <form style={{ marginTop: 12, textAlign: 'left' }} onSubmit={async (e) => { e.preventDefault(); const err = await sendFeedback({ kind: 'lesson_fail', lesson, step, body: text }); if (err) toast(err); else setSent(true); }}>
      <p className="small">Sorry about that. What were you trying to learn?</p>
      <FbText value={text} onChange={setText} placeholder="Optional" label="What you were trying to learn" />
      {text.trim() && <div className="row"><button className="btn pri">Send</button></div>}
    </form>
  );
}

/** Next visit after a pass ends without renewal: one question, once. */
export function PassLapseSheet() {
  const { me, refreshMe, toast } = useApp();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    if (me?.askPass) setOpen(true);
    else if (me?.unlimited && new URLSearchParams(location.search).get('pv') === 'passlapse') { setPreview(true); setOpen(true); } // owner preview
  }, [me?.askPass, me?.unlimited]);
  if (!open) return null;
  const close = async (dismissed: boolean) => {
    setOpen(false);
    if (preview) return;
    const err = await sendFeedback({ kind: 'pass_lapse', body: text, dismissed });
    if (err && !dismissed) toast(err); else if (!dismissed) toast('Thank you.');
    refreshMe();
  };
  return (
    <>
      <div className="scrim" onClick={() => close(true)} />
      <div className="sheet" role="dialog" aria-label="Quick question">
        <div className="grab" />
        <h3 className="hand">What would make Creide worth it for you?</h3>
        <p className="muted">Your pass ended. One honest line helps us more than anything.</p>
        <FbText value={text} onChange={setText} placeholder="Be blunt" label="Your answer" />
        <div className="row"><button className="btn" onClick={() => close(true)}>Not now</button><button className="btn pri" disabled={!text.trim()} onClick={() => close(false)}>Send</button></div>
      </div>
    </>
  );
}

/** Free-text box in Help. */
export function HelpFeedback() {
  const { toast } = useApp();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  if (sent) return <p className="muted" style={{ marginTop: 12 }}>Thanks. Your message was sent.</p>;
  return (
    <form style={{ marginTop: 6 }} onSubmit={(e) => {
      e.preventDefault();
      const sent = text; setSent(true); setText('');
      sendFeedback({ kind: 'help', body: sent }).then((err) => { if (err) { setSent(false); setText(sent); toast(err); } });
    }}>
      <FbText value={text} onChange={setText} placeholder="An idea, a bug, anything" label="Send feedback" />
      <button className={'btn' + (text.trim() ? ' pri' : '')} style={{ width: '100%', marginTop: 10 }} disabled={busy || !text.trim()}>{busy ? 'Sending…' : 'Send feedback'}</button>
    </form>
  );
}
