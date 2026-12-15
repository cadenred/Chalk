import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costInfo, parseTriage, runTriage } from '../lib/server/triage';

const lesson = { title: 'How to be a billionaire in 30 days', steps: ['Why 30 days is too short', 'Compounding', 'Rate of return', 'Putting it together'], at: 0, recent: [] as string[] };

// A stand-in for the small model: answers the way it should for each of Dylan's sentences.
const model = (answers: Record<string, object>) => async (_sys: string, content: string) => {
  const said = /They just said: (".*")$/.exec(content)?.[1] ?? '""';
  const key = Object.keys(answers).find((k) => said.includes(k));
  return key ? JSON.stringify(answers[key]) : 'not json at all';
};
const call = model({
  'okay so I actually want to learn how to make money': { intent: 'direction', say: "Ah, you want to know how to actually make the money. This lesson doesn't go that way. Want to change direction?", topic: '' },
  "I don't want a lesson on": { intent: 'direction', say: '', topic: '' },
  'why does compounding grow so fast?': { intent: 'question', say: 'ignored', topic: '' },
  'how do bananas grow': { intent: 'new_topic', say: '', topic: 'how bananas grow' },
});

test('"okay so I actually want to..." is a change of direction with words to show', async () => {
  const t = await runTriage({ ...lesson, text: 'okay so I actually want to learn how to make money' }, call);
  assert.equal(t.intent, 'direction');
  assert.match(t.say, /change direction\?$/);
});

test('a direction with no words still gets plain ones', async () => {
  const t = await runTriage({ ...lesson, text: "I don't want a lesson on compounding, teach me how to earn" }, call);
  assert.equal(t.intent, 'direction');
  assert.match(t.say, /Want to change direction\?/);
});

test('a real question stays a question, with no card text', async () => {
  const t = await runTriage({ ...lesson, text: 'why does compounding grow so fast?' }, call);
  assert.equal(t.intent, 'question');
  assert.equal(t.say, '');
});

test('a different subject offers a new lesson on it', async () => {
  const t = await runTriage({ ...lesson, text: 'how do bananas grow' }, call);
  assert.equal(t.intent, 'new_topic');
  assert.match(t.say, /new lesson on how bananas grow\?/);
});

test('garbage from the model, or a failing call, is "unclear" (the app then asks which)', async () => {
  assert.equal(parseTriage('nonsense').intent, 'unclear');
  const t = await runTriage({ ...lesson, text: 'hm' }, async () => { throw new Error('down'); });
  assert.equal(t.intent, 'unclear');
});

test('a library lesson: your own copy, and it costs a lesson on a new day', () => {
  assert.deepEqual(costInfo({ mine: false, status: 'complete', hidden: false, owner: false, sameDay: false }), { copy: true, cost: true });
  assert.deepEqual(costInfo({ mine: true, status: 'complete', hidden: true, owner: false, sameDay: true }), { copy: false, cost: false });
  assert.deepEqual(costInfo({ mine: false, status: 'complete', hidden: false, owner: true, sameDay: false }), { copy: true, cost: false });
});
