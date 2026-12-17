'use client';
import { useState } from 'react';
import { LearnMore } from './LearnMore';
import { FbText } from './Feedback';

export const DIRECTION_CHIPS = ['Simpler', 'Use an example', 'More visual', 'Step-by-step maths'] as const;
export const CONTINUE_CHIPS = ['Go deeper', 'Give me practice questions', 'Show a real-world example'] as const;

/** Spoken or typed words that sound like "teach it another way" rather than a question. */
export const DIRECTION_RE = /\b(different(ly)?( way| method| approach)?|another (way|method|approach)|other (way|method)|instead|use (an?|some) (example|analogy|diagram|picture)|with (an?) (example|analogy)|more visual|step[- ]by[- ]step|slow(er)? down|go slower|too (fast|slow|hard|easy|basic)|i (don'?t|do not) (get|understand) (it|this)|explain (it|this|that) (differently|again|another way)|teach (it|me|this) (differently|another way|again)|change (the|how)|skip (this|ahead)|focus (on|more))\b/i;
/** "No, I mean...", "that's not what I asked": the learner is correcting the lesson, so it should change course rather than answer on the side. */
export const CORRECTION_RE = /^\s*(no+\b|nope\b|nah\b|wrong\b|not (that|what|really)\b|that'?s not (what|it|right)\b|i (actually )?(mean|meant)\b|what i (mean|meant|want|wanted|asked)\b|(but )?(i|we) (was|were) (asking|talking) (about|of)\b|actually[, ]|you (misunderstood|got it wrong|didn'?t (get|answer))\b|i (didn'?t|did not) (ask|mean) )|\b(i (actually |really )?(mean|meant)|not what i (asked|meant|wanted)|what i (actually|really) (mean|meant|want|wanted|asked)|you('re| are) (not|off|missing))\b/i;

/** A plain question about the lesson ("why does that happen?", "what is a ventricle?"). It must start like a question and not push for a different lesson. */
export const PLAIN_Q_RE = /^(?!.*\b(i (don'?t |do not )?(want|need|said|asked|meant)|teach me|show me how|instead|rather|actually|can'?t you|why can'?t you|could you (teach|show)|stop|no[, ]))\s*(why|what|what'?s|whats|how come|who|whom|when|where|which|how (does|do|is|are|did|can|come|many|much|long|far|big)|is|are|does|do|did|was|were|explain)\b/i;

/** "Teach it differently": quick chips, or say it your way. */
export function DirectionSheet({ onPick, onClose, busy }: { onPick: (text: string) => void; onClose: () => void; busy: boolean }) {
  const [text, setText] = useState('');
  return (
    <>
      <div className="scrim" onClick={() => !busy && onClose()} />
      <div className="sheet" role="dialog" aria-label="Teach it differently">
        <div className="grab" />
        <h3 className="hand">How should Creide teach the rest?</h3>
        <div className="chips">
          {DIRECTION_CHIPS.map((c) => <button key={c} className="chip" disabled={busy} onClick={() => onPick(c)}>{c}</button>)}
        </div>
        <FbText value={text} onChange={setText} placeholder="Or say it your way" label="Your way" />
        <div className="row">
          <button className="btn" disabled={busy} onClick={onClose}>Keep it as it is</button>
          <button className="btn pri" disabled={busy || text.trim().length < 2} onClick={() => onPick(text.trim())}>{busy ? 'Changing…' : 'Change it'}</button>
        </div>
      </div>
    </>
  );
}

/** After the end: keep going on the same lesson. */
export function ContinueSheet({ onPick, onClose, busy }: { onPick: (text: string) => void; onClose: () => void; busy: boolean }) {
  const [text, setText] = useState('');
  return (
    <>
      <div className="scrim" onClick={() => !busy && onClose()} />
      <div className="sheet" role="dialog" aria-label="Keep going">
        <div className="grab" />
        <h3 className="hand">Keep going</h3>
        <p className="muted">Ask anything about this topic and the lesson carries on, on the same board.</p>
        <div className="chips">
          {CONTINUE_CHIPS.map((c) => <button key={c} className="chip ghost" disabled={busy} onClick={() => onPick(c)}>{c}</button>)}
        </div>
        <FbText value={text} onChange={setText} placeholder="What do you want next?" label="What next" />
        <div className="row">
          <button className="btn" disabled={busy} onClick={onClose}>Cancel</button>
          <button className="btn pri" disabled={busy || text.trim().length < 2} onClick={() => onPick(text.trim())}>{busy ? 'One moment…' : 'Keep going'}</button>
        </div>
      </div>
    </>
  );
}

/** A new topic: offer a fresh lesson instead of stretching this one. */
export function NewTopicSheet({ text, onNew, onClose }: { text: string; onNew: () => void; onClose: () => void }) {
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet" role="dialog" aria-label="New topic">
        <div className="grab" />
        <h3 className="hand">That&rsquo;s a new topic</h3>
        <p className="muted">&ldquo;{text}&rdquo; deserves its own lesson.</p>
        <div className="row"><button className="btn" onClick={onClose}>Back to this lesson</button><button className="btn pri" onClick={onNew}>Start a new lesson</button></div>
      </div>
    </>
  );
}

/** Not sure if it's a question or a change of plan: let the learner say. */
export function ChooseSheet({ text, onAnswer, onChange, onClose, busy }: { text: string; onAnswer: () => void; onChange: () => void; onClose: () => void; busy: boolean }) {
  return (
    <>
      <div className="scrim" onClick={() => !busy && onClose()} />
      <div className="sheet" role="dialog" aria-label="Answer or change">
        <div className="grab" />
        <h3 className="hand">What do you want?</h3>
        <p className="muted">&ldquo;{text}&rdquo;</p>
        <div className="row">
          <button className="btn" disabled={busy} onClick={onAnswer}>Answer this</button>
          <button className="btn pri" disabled={busy} onClick={onChange}>{busy ? 'Changing…' : 'Change direction'}</button>
        </div>
      </div>
    </>
  );
}

/** Changing a library lesson makes your own copy, which uses one of today's lessons. */
export function ConfirmCostSheet({ onGo, onClose, busy }: { onGo: () => void; onClose: () => void; busy: boolean }) {
  return (
    <>
      <div className="scrim" onClick={() => !busy && onClose()} />
      <div className="sheet" role="dialog" aria-label="Make your own version">
        <div className="grab" />
        <h3 className="hand">Make your own version?</h3>
        <p className="muted">This lesson is shared, so Creide makes you your own copy to change. The original stays as it is. <LearnMore to="questions" text="Learn more" /></p>
        <div className="row">
          <button className="btn" disabled={busy} onClick={onClose}>Keep watching</button>
          <button className="btn pri" disabled={busy} onClick={onGo}>{busy ? 'One moment…' : 'Change direction'}</button>
        </div>
      </div>
    </>
  );
}

/** They want the lesson to go somewhere it doesn't: say so in Creide's words and let them choose. */
export function DirectionCard({ say, note, busy, onGo, onClose }: { say: string; note: string; busy: boolean; onGo: () => void; onClose: () => void }) {
  return (
    <>
      <div className="scrim" onClick={() => !busy && onClose()} />
      <div className="sheet" role="dialog" aria-label="Change direction">
        <div className="grab" />
        <p className="say">{say}</p>
        {note && <p className="muted">{note}</p>}
        <div className="row">
          <button className="btn" disabled={busy} onClick={onClose}>Keep going</button>
          <button className="btn pri" disabled={busy} onClick={onGo}>{busy ? 'One moment…' : 'Change direction'}</button>
        </div>
      </div>
    </>
  );
}

/** A different subject altogether: offer a new lesson. */
export function TopicCard({ say, onGo, onClose }: { say: string; onGo: () => void; onClose: () => void }) {
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet" role="dialog" aria-label="New lesson">
        <div className="grab" />
        <p className="say">{say}</p>
        <div className="row">
          <button className="btn" onClick={onClose}>Keep going</button>
          <button className="btn pri" onClick={onGo}>Start new lesson</button>
        </div>
      </div>
    </>
  );
}
