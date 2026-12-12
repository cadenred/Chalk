/** What someone studies, from onboarding. Used to put matching library lessons first. */
export interface Study { id: string; label: string; match: RegExp; examples: string[] }

export const STUDIES: Study[] = [
  { id: 'engineering', label: 'Engineering', match: /engineer|electric|electron|circuit|mechanic|thermo|civil|signal|power|control|physics/i,
    examples: ["Thevenin's theorem", 'How a transistor works', 'What a Fourier transform does'] },
  { id: 'health', label: 'Medicine & health', match: /medic|health|anatom|physiolog|biolog|pharma|nurs|disease|cell|heart|immun/i,
    examples: ['How the heart pumps blood', 'How vaccines train the immune system', 'What the kidneys actually do'] },
  { id: 'science', label: 'Science', match: /physic|chemi|biolog|science|astronom|quantum|atom|evolution|genetic/i,
    examples: ['Why the sky is blue', 'How DNA copies itself', 'What entropy really means'] },
  { id: 'computing', label: 'Computing', match: /comput|program|software|code|data|algorithm|network|machine learning|\bai\b|neural/i,
    examples: ['How AI models learn', 'What recursion is', 'How the internet sends data'] },
  { id: 'business', label: 'Business', match: /business|econom|account|financ|market|manage|invest|interest|inflation/i,
    examples: ['How compound interest works', 'What inflation does to savings', 'How supply and demand set prices'] },
  { id: 'school', label: 'Secondary school', match: /math|algebra|geometr|trigonometr|calculus|biolog|chemi|physic|english|history|geograph|science/i,
    examples: ['How to solve quadratic equations', 'How photosynthesis works', 'What causes the seasons'] },
  { id: 'curious', label: 'Just curious', match: /$^/,
    examples: ['How planes stay in the air', 'Why we dream', 'How a fridge makes things cold'] },
];

export const STUDY_IDS = STUDIES.map((s) => s.id) as [string, ...string[]];
export const studyById = (id?: string | null) => STUDIES.find((s) => s.id === id) ?? null;

/** Put lessons that match the study first, keeping the original order otherwise. */
export function byStudy<T extends { title?: string | null; subject?: string | null }>(items: T[], id?: string | null): T[] {
  const s = studyById(id);
  if (!s || s.id === 'curious') return items;
  const hit = (x: T) => s.match.test(`${x.subject ?? ''} ${x.title ?? ''}`);
  return [...items.filter(hit), ...items.filter((x) => !hit(x))];
}
