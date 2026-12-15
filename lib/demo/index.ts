/* Hand-built lessons that play with no API keys: the Thevenin demo .
 * Voice falls back to the browser, taps use the pre-written explanations. */
import type { Outline, StaticExplain, Step } from '../types';
import data from './thevenin.json';

export interface StaticLesson { outline: Outline; steps: Step[]; explain: Record<string, StaticExplain>; query: string }

export const DEMO_ID = 'demo';
export const DEMO = { ...(data as unknown as Omit<StaticLesson, 'query'>), query: "Teach me Thevenin's theorem" } as StaticLesson;
export const DEMO_QUERY = DEMO.query;

const STATIC: Record<string, StaticLesson> = { [DEMO_ID]: DEMO };
export function staticLesson(id: string): StaticLesson | null { return STATIC[id] ?? null; }

