/* A "snapped question" lesson: the question read from a photo, worked step by step, then checked.
   The lesson's stored query starts with this marker so the writer knows to solve and verify. */
export const SOLVE_PREFIX = '[solve] ';
export const isSolve = (q: string) => q.startsWith(SOLVE_PREFIX);
export const plainQuery = (q: string) => (isSolve(q) ? q.slice(SOLVE_PREFIX.length) : q);
