/* The hand-built demo lesson (Thevenin's theorem). It plays with no API keys:
 * voice falls back to the browser, taps use the pre-written explanations below. */
import type { Outline, StaticExplain, Step } from '../types';
import data from './thevenin.json';

export const DEMO_ID = 'demo';
export const DEMO = data as unknown as { outline: Outline; steps: Step[]; explain: Record<string, StaticExplain> };
export const DEMO_QUERY = "Teach me Thevenin's theorem";
