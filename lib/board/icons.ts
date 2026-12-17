/* Creide icons: simple line drawings the model can place by name instead of
 * drawing boxes. Each is SVG path data in a 100x100 box, stroked only (filled
 * parts end in "F"-tagged paths). Keep them plain and recognisable, like a
 * teacher's quick sketch. */

export interface Icon { d: string[]; fill?: string[] }

const I = (d: string[], fill?: string[]): Icon => ({ d, fill });

export const ICONS: Record<string, Icon> = {
  person: I(['M50 14a11 11 0 1 0 0.1 0', 'M50 36v30', 'M30 46q20 -8 40 0', 'M50 66l-14 24', 'M50 66l14 24']),
  people: I(['M34 22a9 9 0 1 0 0.1 0', 'M34 40v24M20 50q14 -6 28 0M34 64l-10 20M34 64l10 20', 'M68 26a8 8 0 1 0 0.1 0', 'M68 42v22M56 51q12 -5 24 0M68 64l-9 18M68 64l9 18']),
  house: I(['M16 48L50 18L84 48', 'M24 42v42h52v-42', 'M43 84v-22h14v22', 'M60 50h10v10h-10z']),
  hut: I(['M12 52Q50 6 88 52', 'M12 52q38 8 76 0', 'M22 54v32h56v-32', 'M43 86v-20q7 -6 14 0v20', 'M30 34l-6 10M44 26l-4 12M58 26l3 12M70 34l6 10']),
  castle: I(['M14 88V40h10v8h10v-8h10v8h12v-8h10v8h10v-8h10v48z', 'M42 88V68q8 -10 16 0v20', 'M22 56h8v8h-8zM70 56h8v8h-8z', 'M50 40V16l14 5l-14 5']),
  ship: I(['M10 66h80l-12 16H22z', 'M48 66V12', 'M48 14Q74 30 48 58', 'M44 18Q22 36 44 60', 'M48 12l12 4l-12 4']),
  canoe: I(['M8 58q42 22 84 0', 'M8 58q42 6 84 0', 'M34 60l14 -34M48 26l3 -6', 'M62 60l-8 -26M54 34l-2 -6']),
  plane: I(['M50 10q5 0 5 10v20l32 16v8l-32 -8v20l10 8v6l-15 -4l-15 4v-6l10 -8v-20l-32 8v-8l32 -16v-20q0 -10 5 -10z']),
  car: I(['M12 64v-12l10 -4l12 -14h30l14 14l10 4v12z', 'M38 36v12M24 48h54', 'M30 66a8 8 0 1 0 0.1 0', 'M70 66a8 8 0 1 0 0.1 0']),
  train: I(['M26 14h48q8 0 8 8v46q0 8 -8 8h-48q-8 0 -8 -8v-46q0 -8 8 -8z', 'M24 24h52v22h-52z', 'M32 62a4 4 0 1 0 0.1 0M68 62a4 4 0 1 0 0.1 0', 'M34 76l-10 12M66 76l10 12']),
  sun: I(['M50 32a18 18 0 1 0 0.1 0', 'M50 8v12M50 80v12M8 50h12M80 50h12M20 20l9 9M71 71l9 9M80 20l-9 9M29 71l-9 9']),
  moon: I(['M62 14a36 36 0 1 0 22 52a28 28 0 1 1 -22 -52z']),
  star: I(['M50 10l11 26l28 2l-21 18l7 28l-25 -15l-25 15l7 -28l-21 -18l28 -2z']),
  cloud: I(['M26 70h50a14 14 0 0 0 0 -28a20 20 0 0 0 -38 -6a16 16 0 0 0 -12 34z']),
  rain: I(['M26 56h50a14 14 0 0 0 0 -28a20 20 0 0 0 -38 -6a16 16 0 0 0 -12 34z', 'M32 66l-6 14M50 66l-6 14M68 66l-6 14']),
  lightning: I(['M58 8L28 54h20l-8 38l32 -50h-20z']),
  palm: I(['M50 92q-4 -30 4 -56', 'M54 36q-20 -12 -38 2', 'M54 36q-14 -22 -36 -18', 'M54 36q8 -24 30 -22', 'M54 36q22 -6 34 10', 'M54 36q4 -16 -6 -26', 'M36 92h32']),
  tree: I(['M50 92V60', 'M42 92h16', 'M50 74l-9 -8M50 68l8 -6', 'M50 12c16 0 26 10 26 20c10 4 10 22 -2 26c-4 8 -16 8 -24 4c-8 4 -20 4 -24 -4c-12 -4 -12 -22 -2 -26c0 -10 10 -20 26 -20z']),
  mountain: I(['M6 84L36 30l14 22l12 -18l32 50z', 'M30 41l6 6l6 -6M56 43l6 5l5 -4']),
  waves: I(['M8 40q10 -10 21 0t21 0t21 0t21 0', 'M8 58q10 -10 21 0t21 0t21 0t21 0', 'M8 76q10 -10 21 0t21 0t21 0t21 0']),
  flame: I(['M50 92c-20 0 -30 -16 -24 -34c4 -12 14 -18 12 -34c14 8 24 22 22 36c4 -4 6 -10 6 -16c10 12 12 24 8 34c-4 10 -12 14 -24 14z', 'M50 92c-8 0 -12 -8 -8 -16c2 -4 6 -8 6 -14c8 6 12 14 10 22c-1 5 -4 8 -8 8z']),
  drop: I(['M50 10Q26 44 26 62a24 24 0 0 0 48 0Q74 44 50 10z']),
  leaf: I(['M20 82Q14 26 84 16Q86 78 20 82z', 'M20 82L66 34', 'M38 64l-4 -14M50 52l-2 -14M38 64l14 0M50 52l14 0']),
  eye: I(['M8 50Q50 10 92 50Q50 90 8 50z', 'M50 34a16 16 0 1 0 0.1 0'], ['M50 43a7 7 0 1 0 0.1 0']),
  heart: I(['M50 86C20 64 10 48 14 32c4 -14 22 -20 36 -4c14 -16 32 -10 36 4c4 16 -6 32 -36 54z']),
  brain: I(['M50 20c-6 -8 -20 -8 -24 2c-10 0 -16 10 -12 18c-8 6 -6 20 4 22c0 10 12 16 20 10c4 6 10 6 12 2', 'M50 20c6 -8 20 -8 24 2c10 0 16 10 12 18c8 6 6 20 -4 22c0 10 -12 16 -20 10c-4 6 -10 6 -12 2', 'M50 20v54', 'M30 40q8 2 10 10M70 40q-8 2 -10 10M28 58q8 -2 12 4M72 58q-8 -2 -12 4']),
  hand: I(['M34 90V52l-10 -14q-4 -8 4 -10l10 12V18q0 -6 6 -6t6 6v24V12q0 -6 6 -6t6 6v30V16q0 -6 6 -6t6 6v28V26q0 -6 5 -6t5 6v34q0 18 -14 30z']),
  book: I(['M50 24Q32 14 12 18v58q20 -4 38 6q18 -10 38 -6V18q-20 -4 -38 6z', 'M50 24v58']),
  scroll: I(['M24 20h52q8 0 8 8t-8 8', 'M24 20q-8 0 -8 8t8 8h4v44q0 8 8 8h44q8 0 8 -8t-8 -8h-48', 'M38 44h30M38 54h30M38 64h20']),
  crown: I(['M14 76L10 30l22 20L50 18l18 32l22 -20l-4 46z', 'M14 86h72'], ['M50 14a4 4 0 1 0 0.1 0']),
  coin: I(['M50 14a36 36 0 1 0 0.1 0', 'M50 24a26 26 0 1 0 0.1 0', 'M56 38q-6 -6 -12 0q-4 6 6 10t6 10q-6 6 -12 0M50 30v6M50 64v6']),
  gold: I(['M10 82l10 -22h28l10 22z', 'M42 82l10 -22h28l10 22z', 'M26 60l10 -22h28l10 22z', 'M30 66h10M62 66h10M42 44h10']),
  moneybag: I(['M38 28Q14 52 22 76q6 14 28 14t28 -14Q86 52 62 28z', 'M38 28l-6 -14h36l-6 14', 'M38 28h24', 'M56 50q-6 -6 -12 0q-4 6 6 10t6 10q-6 6 -12 0M50 44v4M50 74v4']),
  scales: I(['M50 14v72M32 86h36', 'M18 28h64', 'M50 18a4 4 0 1 0 0.1 0', 'M18 28L8 56h20zM82 28L72 56h20z', 'M8 56q10 10 20 0M72 56q10 10 20 0']),
  clock: I(['M50 12a38 38 0 1 0 0.1 0', 'M50 24v26l16 12', 'M50 16v4M50 80v4M16 50h4M80 50h4']),
  hourglass: I(['M24 10h52M24 90h52', 'M28 10q0 26 22 40q22 -14 22 -40', 'M28 90q0 -26 22 -40q22 14 22 40', 'M38 82q12 -10 24 0']),
  globe: I(['M50 12a38 38 0 1 0 0.1 0', 'M50 12q-20 38 0 76q20 -38 0 -76', 'M14 38h72M14 62h72']),
  flag: I(['M24 92V10', 'M24 14q16 -8 30 0t30 0v36q-16 8 -30 0t-30 0']),
  key: I(['M30 34a16 16 0 1 0 0.1 0', 'M44 42l42 0v12M72 42v10M60 42v8']),
  lock: I(['M24 46h52v42h-52z', 'M34 46V32a16 16 0 0 1 32 0v14', 'M50 62v10']),
  bulb: I(['M38 70q-16 -14 -14 -32a26 26 0 0 1 52 0q2 18 -14 32z', 'M38 70v10h24v-10M40 86h20', 'M44 70V52l6 6l6 -6v18']),
  battery: I(['M12 32h68v36h-68z', 'M80 42h8v16h-8', 'M22 50h14M29 43v14M56 50h14']),
  magnet: I(['M20 18h20v38a10 10 0 0 0 20 0V18h20v38a30 30 0 0 1 -60 0z', 'M20 32h20M60 32h20']),
  atom: I(['M10 50a40 14 0 1 0 80 0a40 14 0 1 0 -80 0', 'M30 15.4a40 14 60 1 0 40 69.3a40 14 60 1 0 -40 -69.3', 'M70 15.4a40 14 120 1 0 -40 69.3a40 14 120 1 0 40 -69.3'], ['M50 45a5 5 0 1 0 0.1 0']),
  gear: I(['M50 34a16 16 0 1 0 0.1 0', 'M44 10h12l2 10l8 4l9 -6l8 8l-6 9l4 8l10 2v12l-10 2l-4 8l6 9l-8 8l-9 -6l-8 4l-2 10h-12l-2 -10l-8 -4l-9 6l-8 -8l6 -9l-4 -8l-10 -2v-12l10 -2l4 -8l-6 -9l8 -8l9 6l8 -4z']),
  phone: I(['M32 8h36q6 0 6 6v72q0 6 -6 6h-36q-6 0 -6 -6v-72q0 -6 6 -6z', 'M26 20h48M26 78h48', 'M46 85h8']),
  laptop: I(['M20 22h60v42h-60z', 'M8 72h84l-6 8h-72z', 'M42 76h16']),
  flask: I(['M40 10h20M42 10v28L16 82q-2 8 6 8h56q8 0 6 -8L58 38V10', 'M28 64h44', 'M40 74a3 3 0 1 0 0.1 0M58 70a4 4 0 1 0 0.1 0']),
  testtube: I(['M38 10h24M42 10v66a8 8 0 0 0 16 0V10', 'M42 52h16', 'M48 62a2 2 0 1 0 0.1 0']),
  microscope: I(['M18 88h64', 'M50 88v-8a22 22 0 0 0 0 -44', 'M34 16l12 -6l14 30l-12 6z', 'M44 46l-8 6M30 62h20']),
  dna: I(['M34 8C34 30 66 30 66 50S34 70 34 92', 'M66 8C66 30 34 30 34 50S66 70 66 92', 'M38 20h24M44 34h12M44 66h12M38 80h24']),
  cell: I(['M50 10c26 0 40 16 40 40s-14 40 -40 40s-40 -16 -40 -40s14 -40 40 -40z', 'M48 36a14 12 0 1 0 0.1 0', 'M24 64a4 3 0 1 0 0.1 0M70 30a5 3 0 1 0 0.1 0M66 68q6 -4 10 2'], ['M48 44a4 4 0 1 0 0.1 0']),
  germ: I(['M50 28a22 22 0 1 0 0.1 0', 'M50 28v-14M50 72v14M28 50h-14M72 50h14M34 34l-9 -9M66 66l9 9M66 34l9 -9M34 66l-9 9', 'M44 44a3 3 0 1 0 0.1 0M58 54a4 4 0 1 0 0.1 0']),
  molecule: I(['M50 38a12 12 0 1 0 0.1 0', 'M22 70a8 8 0 1 0 0.1 0', 'M78 70a8 8 0 1 0 0.1 0', 'M42 58l-14 8M58 58l14 8']),
  apple: I(['M50 32c-10 -8 -34 -6 -34 20c0 24 18 40 34 32c16 8 34 -8 34 -32c0 -26 -24 -28 -34 -20z', 'M50 32q0 -14 8 -20', 'M54 22q12 -10 20 0q-10 8 -20 0']),
  fish: I(['M14 50q30 -30 62 0q-32 30 -62 0z', 'M76 50l14 -14v28z', 'M30 46a2 2 0 1 0 0.1 0']),
  bird: I(['M10 46q20 -18 40 4q20 -22 40 -4', 'M50 50q-2 6 0 10']),
  cocoa: I(['M50 8c18 10 24 30 22 46s-10 34 -22 38c-12 -4 -20 -22 -22 -38s4 -36 22 -46z', 'M50 8v84', 'M38 18q-6 32 0 66M62 18q6 32 0 66', 'M50 8q2 -4 6 -6']),
  drum: I(['M30 12q20 -7 40 0q-20 7 -40 0z', 'M30 12q14 38 0 76M70 12q-14 38 0 76', 'M30 88q20 7 40 0', 'M38 16L43 50L38 86M50 18v70M62 16L57 50L62 86']),
  sword: I(['M50 6l6 12v52h-12v-52z', 'M32 70h36', 'M50 70v18', 'M44 92h12']),
  shield: I(['M50 8l34 12v24q0 30 -34 48q-34 -18 -34 -48v-24z', 'M50 20v62M26 46h48']),
  pyramid: I(['M8 82L50 18l42 64z', 'M50 18l12 64', 'M30 50h28M20 66h42']),
  factory: I(['M10 88V48l20 -12v12l20 -12v12l20 -12v52z', 'M74 88V16h10v72', 'M20 64h8v8h-8zM40 64h8v8h-8zM60 64h8v8h-8z', 'M80 12q4 -6 10 -4']),
  tower: I(['M50 8v82', 'M34 90L46 24h8l12 66', 'M38 70h24M42 46h16', 'M38 18q12 -10 24 0M30 12q20 -16 40 0']),
  question: I(['M32 34q0 -22 18 -22t18 18q0 12 -18 22v12', 'M50 80a3 3 0 1 0 0.1 0']),
  warning: I(['M50 10L92 86H8z', 'M50 36v26', 'M50 72a3 3 0 1 0 0.1 0']),
  check: I(['M16 52l22 22l46 -48']),
  cross: I(['M20 20l60 60M80 20l-60 60']),
  arrow_up: I(['M50 88V14M30 34l20 -20l20 20']),
  magnifier: I(['M42 14a28 28 0 1 0 0.1 0', 'M62 62l26 26']),
  thermometer: I(['M42 66V16a8 8 0 0 1 16 0v50a16 16 0 1 1 -16 0z', 'M50 40v34', 'M62 24h6M62 34h6M62 44h6']),
  pendulum: I(['M20 12h60', 'M50 12l20 56', 'M70 76a8 8 0 1 0 0.1 0', 'M50 12v50'], []),
  spring: I(['M50 8v10l-18 6l36 8l-36 8l36 8l-36 8l36 8l-18 6v10', 'M36 82h28v10h-28z']),
  lens: I(['M50 8q22 42 0 84q-22 -42 0 -84z', 'M8 50h84']),
  prism: I(['M50 14L86 78H14z', 'M4 44l34 12', 'M62 52l32 -12M64 56l30 0M64 60l30 10']),
  wheel: I(['M50 12a38 38 0 1 0 0.1 0', 'M50 44a6 6 0 1 0 0.1 0', 'M50 12v32M50 56v32M12 50h32M56 50h32']),
  tooth: I(['M30 14c-14 4 -16 22 -10 36c4 10 4 22 6 34c2 8 10 8 12 0l4 -18q4 -8 8 0l4 18c2 8 10 8 12 0c2 -12 2 -24 6 -34c6 -14 4 -32 -10 -36c-8 -2 -14 4 -20 4s-12 -6 -20 -4z']),
  lungs: I(['M50 10v34', 'M50 40q-6 -4 -12 0M50 40q6 -4 12 0', 'M40 30c-20 4 -28 30 -28 52c0 8 8 10 16 6l12 -8q6 -4 6 -12V36q0 -6 -6 -6z', 'M60 30c20 4 28 30 28 52c0 8 -8 10 -16 6l-12 -8q-6 -4 -6 -12V36q0 -6 6 -6z']),
};

/** Words the model might use for an icon. */
export const ICON_ALIAS: Record<string, string> = {
  man: 'person', woman: 'person', human: 'person', student: 'person', trader: 'person', merchant: 'person', crowd: 'people', group: 'people', family: 'people',
  home: 'house', building: 'house', fort: 'castle', castle_fort: 'castle', boat: 'ship', sailboat: 'ship', airplane: 'plane', aeroplane: 'plane', jet: 'plane',
  vehicle: 'car', palm_tree: 'palm', water: 'waves', sea: 'waves', ocean: 'waves', fire: 'flame', water_drop: 'drop', droplet: 'drop', plant: 'leaf',
  money: 'coin', cash: 'coin', cedi: 'coin', gold_bar: 'gold', gold_bars: 'gold', bag: 'moneybag', balance: 'scales', justice: 'scales', time: 'clock',
  world: 'globe', earth: 'globe', lightbulb: 'bulb', light: 'bulb', idea: 'bulb', cog: 'gear', machine: 'gear', mobile: 'phone', computer: 'laptop',
  beaker: 'flask', chemistry: 'flask', bacteria: 'germ', virus: 'germ', water_molecule: 'molecule', cocoa_pod: 'cocoa', cacao: 'cocoa', talking_drum: 'drum',
  weapon: 'sword', war: 'sword', defence: 'shield', defense: 'shield', industry: 'factory', radio_tower: 'tower', antenna: 'tower', signal: 'tower',
  search: 'magnifier', zoom: 'magnifier', temperature: 'thermometer', lung: 'lungs', teeth: 'tooth', danger: 'warning', yes: 'check', no: 'cross', up: 'arrow_up',
  growth: 'arrow_up', rain_cloud: 'rain', storm: 'lightning', electricity: 'lightning', king: 'crown', queen: 'crown', chief: 'crown', ruler: 'crown',
  map: 'globe', paper: 'scroll', document: 'scroll', law: 'scroll', history: 'scroll',
};

export function findIcon(name: unknown): Icon | null {
  if (typeof name !== 'string') return null;
  const k = name.toLowerCase().trim().replace(/[\s-]+/g, '_');
  return ICONS[k] ?? ICONS[ICON_ALIAS[k] ?? ''] ?? ICONS[k.replace(/s$/, '')] ?? null;
}

export const ICON_NAMES = Object.keys(ICONS);
