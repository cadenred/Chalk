/* Model-written LaTeX often loses its backslashes on the way through JSON ("\frac" becomes a form feed + "rac",
 * "\times" a tab + "imes"), or lands in a plain text element. These put it back. */

// LaTeX commands that start with a letter JSON treats as an escape (\b \f \n \r \t)
const ESC_WORDS = new Set([
  'frac', 'dfrac', 'tfrac', 'forall', 'flat', 'footnotesize',
  'times', 'theta', 'Theta', 'tau', 'text', 'textbf', 'textit', 'textrm', 'tan', 'tanh', 'to', 'top', 'triangle', 'tilde', 'therefore', 'tfrac',
  'beta', 'bar', 'binom', 'boxed', 'bf', 'big', 'Big', 'bigg', 'bullet', 'because', 'bmod', 'bot', 'begin',
  'nu', 'neq', 'ne', 'nabla', 'neg', 'not', 'notin', 'nless', 'ngtr', 'nexists', 'newline',
  'rho', 'right', 'rightarrow', 'Rightarrow', 'rangle', 'rm', 'rceil', 'rfloor', 'real',
]);
const startsEsc = (w: string) => 'bfnrt'.includes(w[0]) && ![...ESC_WORDS].some((c) => w === c || (w.startsWith(c) && !/[a-z]/.test(w[c.length])));

/** Before JSON.parse: double the backslash of LaTeX commands so they survive (\frac stays \frac, \n before text stays a newline). */
export function protectLatex(json: string) {
  return json.replace(/\\\\|\\(u[0-9a-fA-F]{4}|[a-zA-Z]+)/g, (m, w?: string) => {
    if (!w) return m; // an escaped backslash already
    if (/^u[0-9a-fA-F]{4}/.test(w)) return m; // é
    if ('bfnrt'.includes(w[0]) && startsEsc(w)) return m; // a real \n, \t... followed by words
    return '\\\\' + w;
  });
}

/** Repair TeX that lost backslashes to JSON escapes, or never had them ("frac{y}{6}"). */
export function repairTex(t: string) {
  return t
    .replace(/\f/g, '\\f').replace(/\t/g, '\\t').replace(/\u0008/g, '\\b').replace(/\r(?=[a-z])/g, '\\r').replace(/\n(?=[a-z])/g, '\\n')
    .replace(/(^|[^\\a-zA-Z])(d?frac|sqrt|times|cdot|theta|alpha|beta|pi|Delta|Omega|omega|lambda|mu|sum|int|infty|approx|leq|geq|neq|pm)(?=[{\s_^\\(]|$)/g, '$1\\$2');
}

/** Text that is really maths (has TeX commands or ^{} / _{} groups). */
export const looksLikeTex = (s: string) => /\\[a-zA-Z]{2,}|[\^_]\{|(^|[^a-zA-Z])d?frac\{/.test(s);

/** Plain-words version of TeX for captions: \frac{a}{b} -> a/b, drop the rest of the markup. */
export function texToPlain(s: string) {
  let t = repairTex(s);
  for (let i = 0; i < 4; i++) t = t.replace(/\\d?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)');
  return t.replace(/\\sqrt\{([^{}]*)\}/g, '√($1)').replace(/\\times/g, '×').replace(/\\cdot/g, '·').replace(/\\(left|right)/g, '')
    .replace(/\\([a-zA-Z]+)/g, '$1').replace(/[{}]/g, '').replace(/\$/g, '');
}
