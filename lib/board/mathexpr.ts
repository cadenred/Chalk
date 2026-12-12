/* Tiny safe expression evaluator for plots: numbers, x, + - * / ^, parentheses,
 * and common functions. No eval(). */

const FN: Record<string, (a: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp,
  ln: Math.log, log: Math.log10, floor: Math.floor, ceil: Math.ceil, sign: Math.sign,
};
const CONST: Record<string, number> = { pi: Math.PI, e: Math.E };

type Tok = { t: 'n'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string };

function lex(s: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const num = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i));
    if (num) { out.push({ t: 'n', v: parseFloat(num[0]) }); i += num[0].length; continue; }
    const id = /^[a-z_][a-z0-9_]*/i.exec(s.slice(i));
    if (id) { out.push({ t: 'id', v: id[0].toLowerCase() }); i += id[0].length; continue; }
    if ('+-*/^(),'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    throw new Error(`Unexpected "${c}"`);
  }
  return out;
}

/** Compile an expression in x to a function. Throws on bad input. */
export function compile(src: string): (x: number) => number {
  const toks = lex(src.replace(/\*\*/g, '^'));
  let p = 0;
  const peek = () => toks[p];
  const eat = (v?: string) => {
    const t = toks[p++];
    if (!t || (v && t.v !== v)) throw new Error(`Expected ${v ?? 'token'}`);
    return t;
  };
  type N = (x: number) => number;
  const expr = (): N => {
    let l = term();
    while (peek() && (peek().v === '+' || peek().v === '-')) {
      const o = eat().v; const r = term(); const a = l;
      l = o === '+' ? (x) => a(x) + r(x) : (x) => a(x) - r(x);
    }
    return l;
  };
  const term = (): N => {
    let l = unary();
    for (;;) {
      const t = peek();
      if (t && (t.v === '*' || t.v === '/')) {
        const o = eat().v; const r = unary(); const a = l;
        l = o === '*' ? (x) => a(x) * r(x) : (x) => a(x) / r(x);
      } else if (t && (t.t === 'n' || t.t === 'id' || t.v === '(')) {
        // implicit multiplication: 2x, 3sin(x), (x+1)(x-1)
        const r = unary(); const a = l; l = (x) => a(x) * r(x);
      } else break;
    }
    return l;
  };
  const unary = (): N => {
    if (peek() && peek().v === '-') { eat(); const a = unary(); return (x) => -a(x); }
    if (peek() && peek().v === '+') { eat(); return unary(); }
    return power();
  };
  const power = (): N => {
    const b = atom();
    if (peek() && peek().v === '^') { eat(); const e = unary(); return (x) => Math.pow(b(x), e(x)); }
    return b;
  };
  const atom = (): N => {
    const t = eat();
    if (t.t === 'n') { const v = t.v; return () => v; }
    if (t.t === 'id') {
      if (t.v === 'x') return (x) => x;
      if (t.v in CONST) { const v = CONST[t.v]; return () => v; }
      const f = FN[t.v];
      if (!f) throw new Error(`Unknown name ${t.v}`);
      eat('('); const a = expr(); eat(')');
      return (x) => f(a(x));
    }
    if (t.v === '(') { const a = expr(); eat(')'); return a; }
    throw new Error(`Unexpected ${t.v}`);
  };
  const f = expr();
  if (p !== toks.length) throw new Error('Trailing input');
  return f;
}
