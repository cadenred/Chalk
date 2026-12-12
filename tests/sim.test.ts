import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../lib/circuit/sim';
import { parseValue, fmtValue } from '../lib/circuit/netlist';

const NET = `V1 n1 0 12
R1 n1 n2 4
R2 n2 0 6
R3 n2 a 2
RL a 0 3.6`;

test('thevenin of the demo circuit', () => {
  const r = simulate(NET, { thevenin: { a: 'a', b: '0' }, remove: ['RL'] });
  assert.ok(r.ok);
  assert.equal(r.thevenin!.vth, 7.2);
  assert.equal(r.thevenin!.rth, 4.4);
});
test('load current matches equivalent', () => {
  const r = simulate(NET);
  const rl = r.comps.find((c) => c.name === 'RL')!;
  assert.ok(Math.abs(rl.current - 0.9) < 1e-6);
  const v1 = r.comps.find((c) => c.name === 'V1')!;
  assert.ok(v1.current < 0); // source delivers power: current flows out of + terminal
});
test('current source and units', () => {
  const r = simulate('I1 0 a 2m\nR1 a 0 1k');
  assert.equal(r.nodes.a, 2);
  assert.equal(parseValue('4.7k'), 4700);
  assert.equal(parseValue('10u'), 1e-5);
  assert.equal(fmtValue('R', 4700), '4.7 kΩ');
  assert.equal(fmtValue('V', 12), '12 V');
  assert.equal(fmtValue('R', 4), '4Ω');
});
