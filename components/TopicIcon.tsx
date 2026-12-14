import { ICONS } from '@/lib/board/icons';

/* When a library card has no photo: a chalk drawing that fits the topic, in coloured chalk. */
const PICK: [RegExp, string][] = [
  [/circuit|electr|current|voltage|resist|thevenin|ohm|battery/i, 'bulb'], [/magnet/i, 'magnet'], [/atom|nuclear|quantum/i, 'atom'],
  [/chem|acid|reaction|molecule|bond/i, 'flask'], [/cell|biolog|organism/i, 'cell'], [/gene|dna|heredit/i, 'dna'], [/heart|blood|circulat/i, 'heart'],
  [/brain|neuro|psych|mind/i, 'brain'], [/lung|breath|respir/i, 'lungs'], [/germ|virus|bacteri|disease|malaria/i, 'germ'], [/eye|vision|light|optic|lens/i, 'eye'],
  [/plant|photosynth|leaf|tree|forest/i, 'leaf'], [/market|business|sell|sales|money|econom|finance|price|bank|account/i, 'moneybag'],
  [/math|algebra|equation|calcul|fraction|geometry|number/i, 'scales'], [/history|empire|king|war|ancient/i, 'crown'], [/geograph|country|map|continent|world/i, 'globe'],
  [/space|planet|star|moon|astro|solar/i, 'star'], [/weather|rain|climate|cloud/i, 'rain'], [/water|ocean|sea|river/i, 'waves'], [/fire|heat|energy|thermo/i, 'flame'],
  [/computer|code|program|software|ai|internet|data/i, 'laptop'], [/machine|engine|mechan|gear/i, 'gear'], [/time|clock/i, 'clock'], [/law|justice|court/i, 'scales'],
  [/book|literature|poem|story|english|language/i, 'book'], [/food|nutrition|cook|fruit/i, 'apple'], [/car|transport|vehicle/i, 'car'], [/fly|plane|flight/i, 'plane'],
];
const COLORS = ['#f2d16b', '#f4a3b8', '#8fc8f0', '#9fdba5', '#f6b07a', '#c4a8f0'];

export function TopicIcon({ text }: { text: string }) {
  const name = PICK.find(([re]) => re.test(text))?.[1] || 'bulb';
  const icon = ICONS[name];
  let h = 0;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const color = COLORS[h % COLORS.length];
  return (
    <svg className="lc-icon" viewBox="0 0 100 100" aria-hidden="true">
      {icon.fill?.map((d, i) => <path key={'f' + i} d={d} fill={color} opacity={0.35} />)}
      {icon.d.map((d, i) => <path key={i} d={d} fill="none" stroke={color} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />)}
    </svg>
  );
}
