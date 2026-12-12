import 'server-only';
/* Recorded lessons for fake mode (CHALK_FAKE_AI=1), written the way the lesson prompt asks:
 * real maps, pictures, icons, timelines and camera moves instead of boxes. They test the
 * board end to end without an AI key, and show what a good lesson looks like. */

type O = Record<string, unknown>;
const seg = (say: string, ...cmds: [number, string, O?][]): O => ({ type: 'seg', say, do: cmds.map(([at, op, rest]) => ({ at, op, ...(rest || {}) })) });
const draw = (id: string): O => ({ id });
const ref = (r: string): O => ({ ref: r });

export interface Recorded { match: RegExp; steps: O[][] }

const ghana: Recorded = {
  match: /ghana/i,
  steps: [
    [
      { type: 'outline', title: 'Why the Name Ghana', subject: 'History', chapters: [{ title: 'Two Ghanas', steps: ['The Gold Coast', 'The ancient empire'] }, { title: 'Taking the name', steps: ['1957: a new name', 'Ghana today'] }] },
      { type: 'step', index: 0, chapter: 0, title: 'The Gold Coast', clear: true },
      { type: 'el', shape: 'map', id: 'wa', x: 8, y: 36, w: 344, h: 250, show: 'Ghana', label: [], places: ['Accra', 'Kumasi', 'Cape Coast'], marks: [{ id: 'elmina', label: 'Elmina', lat: 5.08, lon: -1.35 }] },
      { type: 'el', shape: 'icon', id: 'gold', ref: 'gold', name: 'gold', x: 26, y: 310, size: 58, label: 'gold' },
      { type: 'el', shape: 'icon', id: 'castle', ref: 'castle', name: 'castle', x: 150, y: 306, size: 62, label: 'forts' },
      { type: 'el', shape: 'icon', id: 'ship', ref: 'ship', name: 'ship', x: 270, y: 306, size: 62, label: 'ships' },
      seg('Before nineteen fifty seven, this land had a different name.', [0, 'scene.board.draw', draw('wa.africa.ghana')], [5, 'scene.pointer.trace', ref('wa.africa.ghana')]),
      seg('Its neighbours were Ivory Coast to the west, Burkina Faso to the north, and Togo to the east.', [0, 'scene.board.draw', draw('wa.africa.cote_d_ivoire')], [0, 'scene.board.draw', draw('wa.lbl.cote_d_ivoire')], [8, 'scene.board.draw', draw('wa.africa.burkina_faso')], [8, 'scene.board.draw', draw('wa.lbl.burkina_faso')], [15, 'scene.board.draw', draw('wa.africa.togo')], [15, 'scene.board.draw', draw('wa.lbl.togo')]),
      seg('Europeans arrived on this coast looking for one thing: gold.', [0, 'camera.focus', { ref: 'wa.elmina', zoom: 2.2 }], [1, 'scene.board.draw', draw('wa.elmina')], [9, 'camera.reset'], [9, 'scene.board.draw', draw('gold')]),
      seg('They built forts like the castle at Elmina, and ships carried the gold away.', [3, 'scene.board.draw', draw('castle')], [7, 'scene.pointer.at', ref('wa.elmina')], [10, 'scene.board.draw', draw('ship')]),
      seg('So they called it the Gold Coast. Cape Coast and Accra grew up along it.', [0, 'scene.board.shade', ref('wa.africa.ghana')], [8, 'scene.board.draw', draw('wa.p.cape_coast')], [11, 'scene.board.draw', draw('wa.p.accra')]),
      { type: 'refs', refs: { gold: 'gold', castle: 'the European forts', ship: 'ships taking gold away' } },
      { type: 'end' },
    ],
    [
      { type: 'step', index: 1, chapter: 0, title: 'The ancient empire', clear: true },
      { type: 'el', shape: 'map', id: 'wm', x: 8, y: 50, w: 344, h: 240, show: 'World', label: ['Mali', 'Mauritania', 'Ghana'], marks: [{ id: 'ks', label: 'Koumbi Saleh', lat: 15.77, lon: -7.97, radius_km: 380 }], routes: [{ id: 'south', from: 'ks', to: 'Ghana', label: '~800 km', mover: 'walk' }] },
      seg('The name Ghana is much older than the country. Here is the whole world.', [7, 'scene.board.draw', draw('wm.africa')], [7, 'scene.board.draw', draw('wm.europe')], [8, 'scene.board.draw', draw('wm.asia')], [9, 'scene.board.draw', draw('wm.north_america')], [9, 'scene.board.draw', draw('wm.south_america')], [10, 'scene.board.draw', draw('wm.oceania')]),
      seg('Let us fly in to West Africa.', [0, 'camera.focus', ref('wm.africa')]),
      seg('A thousand years ago, a great empire called Ghana ruled here, in what is now Mali and Mauritania.', [8, 'scene.board.draw', draw('wm.ks.area')], [8, 'scene.board.draw', draw('wm.ks')], [14, 'scene.board.draw', draw('wm.lbl.mali')], [16, 'scene.board.draw', draw('wm.lbl.mauritania')]),
      seg('Ghana was the title of its king. It meant warrior king.', [0, 'scene.pointer.at', ref('wm.ks')], [3, 'scene.board.highlight', ref('wm.ks')]),
      seg('Modern Ghana is down here on the coast, about eight hundred kilometres south.', [0, 'scene.board.shade', ref('wm.africa.ghana')], [2, 'scene.board.draw', draw('wm.lbl.ghana')], [6, 'scene.board.draw', draw('wm.south')]),
      seg('Many Akan families tell that their ancestors came south from that old empire.', [2, 'scene.pointer.at', ref('wm.south')]),
      { type: 'refs', refs: {} },
      { type: 'recap', items: ['The Gold Coast was named by Europeans for the gold they traded.', 'Ghana was an older empire to the north-west, in today’s Mali and Mauritania.'] },
      { type: 'end' },
    ],
    [
      { type: 'step', index: 2, chapter: 1, title: '1957: a new name', clear: true },
      { type: 'el', shape: 'timeline', id: 'tl', x: 30, y: 200, w: 296, from: 1450, to: 2000, events: [{ id: 'pt', year: 1482, label: 'Elmina Castle' }, { id: 'br', year: 1874, label: 'British colony' }, { id: 'ind', year: 1957, label: 'Ghana' }] },
      { type: 'el', shape: 'icon', id: 'star', ref: 'star', name: 'star', x: 140, y: 40, size: 80 },
      { type: 'el', shape: 'text', id: 'starl', ref: 'star', x: 180, y: 146, text: 'the Black Star', size: 20, anchor: 'middle' },
      seg('For almost five hundred years, outsiders named this coast.', [0, 'scene.board.draw', draw('tl.axis')], [3, 'scene.board.draw', draw('tl.pt')]),
      seg('In eighteen seventy four it became a British colony, the Gold Coast.', [2, 'scene.board.draw', draw('tl.br')], [10, 'scene.pointer.at', ref('tl.br')]),
      seg('On the sixth of March, nineteen fifty seven, it became the first colony south of the Sahara to win independence.', [5, 'scene.board.draw', draw('tl.ind')], [6, 'camera.focus', { ref: 'tl.ind', zoom: 1.8 }], [14, 'camera.reset']),
      seg('Kwame Nkrumah chose the old empire’s name on purpose: a proud African past, not a colonial label.', [6, 'scene.board.highlight', ref('tl.ind')]),
      seg('That is why the flag carries a black star: freedom for all of Africa.', [0, 'scene.board.draw', draw('star')], [6, 'scene.board.draw', draw('starl')], [6, 'scene.board.shade', ref('star')]),
      { type: 'refs', refs: { star: 'the Black Star' } },
      { type: 'end' },
    ],
    [
      { type: 'step', index: 3, chapter: 1, title: 'Ghana today', clear: true },
      { type: 'el', shape: 'map', id: 'gh', x: 20, y: 30, w: 320, h: 330, show: 'Ghana', regions: true, neighbors: false, label: ['Ashanti'], places: ['Accra', 'Kumasi', 'Tamale'], water: ['Lake Volta'] },
      seg('Today Ghana has sixteen regions.', [0, 'scene.board.draw', draw('gh.africa.ghana')], [2, 'scene.board.draw', draw('gh.r')]),
      seg('In the middle is Lake Volta, one of the largest man-made lakes in the world.', [4, 'scene.board.draw', draw('gh.water.lake_volta')], [4, 'scene.board.spotlight', ref('gh.water.lake_volta')]),
      seg('The capital, Accra, sits on the coast, and Kumasi is the heart of the Ashanti Region.', [0, 'scene.board.spotlight_off'], [2, 'scene.board.draw', draw('gh.p.accra')], [8, 'scene.board.draw', draw('gh.p.kumasi')], [12, 'scene.board.shade', ref('gh.r.ashanti')], [13, 'scene.board.draw', draw('gh.r.ashanti.t')]),
      seg('In the north, Tamale. The name on all of it still remembers that old empire.', [3, 'scene.board.draw', draw('gh.p.tamale')], [6, 'camera.focus', ref('gh.r.ashanti')], [13, 'camera.reset']),
      { type: 'refs', refs: {} },
      { type: 'recap', items: ['Ghana took its name in 1957 from the ancient Ghana Empire.', 'The name was a choice: an African identity instead of a colonial one.'] },
      { type: 'end' },
    ],
  ],
};

const projectile: Recorded = {
  match: /throw|projectile|ball|curve/i,
  steps: [
    [
      { type: 'outline', title: 'Why a Thrown Ball Curves', subject: 'Physics', chapters: [{ title: 'Two motions', steps: ['Sideways and down', 'The height over time'] }] },
      { type: 'step', index: 0, chapter: 0, title: 'Sideways and down', clear: true },
      { type: 'el', shape: 'icon', id: 'kid', ref: 'thrower', name: 'person', x: 6, y: 210, size: 70 },
      { type: 'el', shape: 'line', id: 'ground', ref: 'ground', points: [[8, 282], [352, 282]] },
      { type: 'el', shape: 'curve', id: 'path', ref: 'path', points: [[60, 226], [110, 150], [170, 118], [230, 150], [282, 226], [300, 280]], dashed: true },
      { type: 'el', shape: 'circle', id: 'b1', ref: 'ball', cx: 110, cy: 150, r: 7 },
      { type: 'el', shape: 'circle', id: 'b2', ref: 'ball', cx: 170, cy: 118, r: 7 },
      { type: 'el', shape: 'circle', id: 'b3', ref: 'ball', cx: 230, cy: 150, r: 7 },
      { type: 'el', shape: 'arrow', id: 'vx1', ref: 'vx', from: [110, 150], to: [150, 150] },
      { type: 'el', shape: 'arrow', id: 'vx2', ref: 'vx', from: [170, 118], to: [210, 118] },
      { type: 'el', shape: 'arrow', id: 'vx3', ref: 'vx', from: [230, 150], to: [270, 150] },
      { type: 'el', shape: 'arrow', id: 'g', ref: 'gravity', from: [170, 126], to: [170, 176] },
      { type: 'el', shape: 'label', id: 'gl', ref: 'gravity', at: [196, 196], to: [172, 170], text: 'gravity pulls down' },
      { type: 'el', shape: 'label', id: 'vl', ref: 'vx', at: [232, 104], to: [208, 116], text: 'same speed sideways' },
      { type: 'el', shape: 'math', id: 'eq', ref: 'eq', x: 40, y: 316, w: 280, h: 44, tex: 'y = v_y t - \\tfrac12 g t^2' },
      seg('Throw a ball and it flies in a smooth curve.', [0, 'scene.board.draw', draw('kid')], [3, 'scene.board.draw', draw('ground')], [6, 'scene.board.draw', draw('path')]),
      seg('Freeze it at three moments.', [2, 'scene.board.draw', draw('b1')], [3, 'scene.board.draw', draw('b2')], [4, 'scene.board.draw', draw('b3')]),
      seg('Sideways, nothing pushes it, so it keeps the same speed the whole way.', [0, 'scene.board.draw', draw('vx1')], [6, 'scene.board.draw', draw('vx2')], [9, 'scene.board.draw', draw('vx3')], [10, 'scene.board.draw', draw('vl')]),
      seg('Downwards, gravity pulls it the whole time, so it slows going up and speeds up coming down.', [0, 'scene.board.draw', draw('g')], [2, 'scene.board.draw', draw('gl')], [4, 'camera.focus', { ref: 'gravity', zoom: 2 }], [14, 'camera.reset']),
      seg('Put those two motions together and you get the curve: a parabola.', [7, 'scene.pointer.trace', ref('path')], [10, 'scene.board.draw', draw('eq')]),
      { type: 'refs', refs: { thrower: 'the thrower', ground: 'the ground', path: 'the ball’s path', ball: 'the ball', vx: 'sideways speed', gravity: 'gravity', eq: 'height over time' } },
      { type: 'end' },
    ],
    [
      { type: 'step', index: 1, chapter: 0, title: 'The height over time', clear: true },
      { type: 'el', shape: 'plot', id: 'h', ref: 'h', x: 40, y: 60, w: 280, h: 200, fn: '10*x - 4.9*x^2', xmin: 0, xmax: 2.2, ymin: 0, ymax: 6, xlabel: 'time (s)', ylabel: 'height (m)' },
      { type: 'el', shape: 'dot', id: 'top', ref: 'top', x: 167, y: 90 },
      { type: 'el', shape: 'label', id: 'topl', ref: 'top', at: [196, 74], to: [170, 88], text: 'top: about 1 s' },
      seg('Plot the height against time and the same curve appears.', [0, 'scene.board.draw', draw('h.axes')], [3, 'scene.board.draw', draw('h')]),
      seg('Thrown up at ten metres per second, it rises for about one second.', [8, 'scene.board.draw', draw('top')], [9, 'scene.board.draw', draw('topl')], [9, 'camera.focus', { ref: 'top', zoom: 2.2 }]),
      seg('Then it falls back down, landing after about two seconds.', [0, 'camera.reset'], [3, 'scene.pointer.trace', ref('h')]),
      { type: 'refs', refs: { h: 'height over time', top: 'the highest point' } },
      { type: 'recap', items: ['Sideways speed stays the same; gravity only changes the up-down speed.', 'Together they make a parabola.'] },
      { type: 'end' },
    ],
  ],
};

const meter: Recorded = {
  match: /multimeter|voltage divider|measure voltage|circuit/i,
  steps: [
    [
      { type: 'outline', title: 'Measuring a Voltage Divider', subject: 'Electronics', chapters: [{ title: 'Measure it', steps: ['The multimeter', 'The divider'] }] },
      { type: 'step', index: 0, chapter: 0, title: 'The multimeter', clear: true },
      { type: 'el', shape: 'image', id: 'mm', ref: 'mm', query: 'digital multimeter', x: 40, y: 34, w: 280, h: 300, parts: [{ id: 'mm_display', label: 'the display', box: [0.361, 0.132, 0.639, 0.250] }, { id: 'mm_dial', label: 'the dial', box: [0.389, 0.323, 0.611, 0.505] }, { id: 'mm_com', label: 'the COM socket', box: [0.472, 0.605, 0.528, 0.650] }] },
      seg('Here is a digital multimeter, the tool for measuring voltage.', [0, 'scene.board.draw', draw('mm')], [6, 'scene.pointer.trace', ref('mm_display')]),
      seg('The number shows up on the display.', [0, 'scene.board.spotlight', ref('mm_display')], [4, 'scene.image.label', { ref: 'mm_display', text: 'reading' }]),
      seg('You pick what to measure with the dial. Turn it to volts.', [0, 'scene.board.spotlight', ref('mm_dial')], [5, 'camera.focus', ref('mm_dial')], [7, 'scene.image.label', { ref: 'mm_dial', text: 'V' }]),
      seg('The black lead always goes in the COM socket.', [0, 'camera.reset'], [0, 'scene.board.spotlight_off'], [5, 'scene.pointer.at', ref('mm_com')], [6, 'scene.image.label', { ref: 'mm_com', text: 'black lead' }]),
      { type: 'refs', refs: { mm: 'the multimeter' } },
      { type: 'end' },
    ],
    [
      { type: 'step', index: 1, chapter: 0, title: 'The divider', clear: true },
      { type: 'el', shape: 'circuit', id: 'ck', x: 20, y: 50, w: 250, h: 220, netlist: 'V1 a 0 9\nR1 a b 1k\nR2 b 0 2k\nPOUT b' },
      { type: 'el', shape: 'icon', id: 'bat', ref: 'ck.V1', name: 'battery', x: 282, y: 110, size: 60, label: '9 V' },
      { type: 'el', shape: 'math', id: 'eq', ref: 'eq', x: 30, y: 300, w: 300, h: 50, tex: 'V_{out}=9\\cdot\\dfrac{2k}{1k+2k}=6\\ \\text{V}' },
      seg('A nine volt battery drives two resistors in a row.', [1, 'scene.board.draw', draw('ck.V1')], [2, 'scene.board.draw', draw('bat')], [6, 'scene.board.draw', draw('ck.R1')], [7, 'scene.board.draw', draw('ck.R2')]),
      seg('The output is taken between them.', [0, 'scene.board.draw', draw('ck.POUT')], [1, 'scene.pointer.at', ref('ck.POUT')]),
      seg('R two is two thirds of the total resistance, so it gets two thirds of the voltage: six volts.', [0, 'scene.board.spotlight', ref('ck.R2')], [8, 'scene.board.spotlight_off'], [10, 'scene.board.draw', draw('eq')]),
      { type: 'refs', refs: { eq: 'the divider formula' } },
      { type: 'recap', items: ['Set the dial to volts and put the black lead in COM.', 'A divider shares the voltage in proportion to resistance.'] },
      { type: 'end' },
    ],
  ],
};

const heartLesson: Recorded = {
  match: /heart/i,
  steps: [
    [
      { type: 'outline', title: 'How the Heart Pumps', subject: 'Biology', chapters: [{ title: 'Two pumps', steps: ['Four rooms', 'One beat'] }] },
      { type: 'step', index: 0, chapter: 0, title: 'Four rooms', clear: true },
      { type: 'el', shape: 'diagram', id: 'hd', name: 'heart', x: 10, y: 36, w: 340, h: 280, flow: true, labels: ['right_atrium', 'right_ventricle', 'left_atrium', 'left_ventricle', 'aorta', 'vena_cava'] },
      seg('Your heart is really two pumps, side by side.', [0, 'scene.board.draw', draw('hd.right_atrium')], [0, 'scene.board.draw', draw('hd.right_ventricle')], [5, 'scene.board.draw', draw('hd.left_atrium')], [5, 'scene.board.draw', draw('hd.left_ventricle')], [6, 'scene.board.draw', draw('hd.septum')]),
      seg('Each side has a small room on top, the atrium, and a big pump below, the ventricle.', [8, 'scene.board.spotlight', ref('hd.right_atrium')], [14, 'scene.board.spotlight', ref('hd.right_ventricle')]),
      seg('Tired blood from your body comes in on the right, through the vena cava.', [0, 'scene.board.spotlight_off'], [6, 'scene.board.draw', draw('hd.vena_cava')], [8, 'scene.board.draw', draw('hd.flow_body_in')], [8, 'scene.board.draw', draw('hd.flow_right')]),
      seg('The right side sends it to your lungs to pick up oxygen.', [0, 'scene.board.draw', draw('hd.pulmonary_artery')], [3, 'scene.board.draw', draw('hd.flow_lungs_out')]),
      seg('It comes back to the left side, and the left ventricle pushes it out to your whole body through the aorta.', [0, 'scene.board.draw', draw('hd.pulmonary_veins')], [0, 'scene.board.draw', draw('hd.flow_lungs_in')], [5, 'scene.board.draw', draw('hd.flow_left')], [7, 'scene.board.shade', ref('hd.left_ventricle')], [8, 'camera.focus', ref('hd.left_ventricle')], [17, 'scene.board.draw', draw('hd.aorta')], [17, 'scene.board.draw', draw('hd.flow_body_out')]),
      seg('That is why its wall is the thickest: it has the longest trip to power.', [0, 'camera.reset'], [3, 'scene.pointer.trace', ref('hd.left_ventricle')]),
      { type: 'refs', refs: {} },
      { type: 'end' },
    ],
    [
      { type: 'step', index: 1, chapter: 0, title: 'One beat', clear: true },
      { type: 'el', shape: 'plot', id: 'ecg', ref: 'ecg', x: 30, y: 90, w: 300, h: 120, fn: 'exp(-((x-1)^2)*200)*1.2 - exp(-((x-1.06)^2)*400)*0.3 + exp(-((x-1.35)^2)*60)*0.25 + exp(-((x-0.8)^2)*80)*0.15', xmin: 0.5, xmax: 1.6, ymin: -0.4, ymax: 1.4, xlabel: 'time', ylabel: '' },
      { type: 'el', shape: 'icon', id: 'hearticon', ref: 'beat', name: 'heart', x: 140, y: 250, size: 80, label: 'about 70 beats a minute' },
      seg('Each beat is an electrical wave that squeezes the atria first, then the ventricles.', [0, 'scene.board.draw', draw('ecg.axes')], [2, 'scene.board.draw', draw('ecg')], [12, 'scene.pointer.trace', ref('ecg')]),
      seg('At rest that happens about seventy times a minute.', [0, 'scene.board.draw', draw('hearticon')]),
      { type: 'refs', refs: { ecg: 'one heartbeat on an ECG', beat: 'heart rate' } },
      { type: 'recap', items: ['The right side pumps to the lungs, the left side to the body.', 'Valves keep the blood moving one way.'] },
      { type: 'end' },
    ],
  ],
};

const magnifier: Recorded = {
  match: /magnif|lens/i,
  steps: [
    [
      { type: 'outline', title: 'How a Magnifying Glass Works', subject: 'Physics', chapters: [{ title: 'Bending light', steps: ['Rays through a lens', 'Why it looks bigger'] }] },
      { type: 'step', index: 0, chapter: 0, title: 'Rays through a lens', clear: true },
      { type: 'el', shape: 'diagram', id: 'ld', name: 'lens', kind: 'convex', object: 2.5, x: 10, y: 60, w: 340, h: 200, labels: ['lens', 'object', 'image'] },
      seg('A magnifying glass is a convex lens: thicker in the middle.', [0, 'scene.board.draw', draw('ld.axis')], [3, 'scene.board.draw', draw('ld.lens')], [8, 'scene.board.draw', draw('ld.focus')]),
      seg('Put a candle far away, past two focal lengths.', [1, 'scene.board.draw', draw('ld.object')]),
      seg('A ray going in parallel bends through the focal point. A ray through the middle goes straight on.', [0, 'scene.board.draw', draw('ld.ray1')], [12, 'scene.board.draw', draw('ld.ray2')], [12, 'scene.board.draw', draw('ld.ray3')]),
      seg('Where they cross, you get a small, upside down image. That is how a camera works.', [0, 'scene.board.draw', draw('ld.image')], [3, 'camera.focus', ref('ld.image')], [12, 'camera.reset']),
      { type: 'refs', refs: {} },
      { type: 'end' },
    ],
    [
      { type: 'step', index: 1, chapter: 0, title: 'Why it looks bigger', clear: true },
      { type: 'el', shape: 'diagram', id: 'lc', name: 'lens', kind: 'convex', object: 0.6, x: 10, y: 50, w: 340, h: 230, labels: ['object', 'image'] },
      { type: 'el', shape: 'icon', id: 'eyeic', ref: 'eye', name: 'eye', x: 296, y: 300, size: 44 },
      seg('Now hold the lens close, with the object inside the focal point.', [0, 'scene.board.draw', draw('lc.axis')], [0, 'scene.board.draw', draw('lc.lens')], [2, 'scene.board.draw', draw('lc.focus')], [8, 'scene.board.draw', draw('lc.object')]),
      seg('The rays spread out after the lens and never meet.', [0, 'scene.board.draw', draw('lc.ray1')], [1, 'scene.board.draw', draw('lc.ray2')], [5, 'scene.board.draw', draw('eyeic')]),
      seg('Your eye traces them back, and sees a bigger, upright image behind the lens.', [2, 'scene.board.draw', draw('lc.traceback')], [5, 'scene.board.draw', draw('lc.image')], [7, 'scene.board.spotlight', ref('lc.image')]),
      { type: 'refs', refs: { eye: 'your eye' } },
      { type: 'recap', items: ['A convex lens bends parallel rays through its focal point.', 'Inside the focal point you see a bigger, upright, virtual image.'] },
      { type: 'end' },
    ],
  ],
};

const water: Recorded = {
  match: /water|h2o|molecule/i,
  steps: [
    [
      { type: 'outline', title: 'Why Water Is Bent', subject: 'Chemistry', chapters: [{ title: 'The shape', steps: ['Inside the atoms', 'The bent molecule'] }] },
      { type: 'step', index: 0, chapter: 0, title: 'Inside the atoms', clear: true },
      { type: 'el', shape: 'diagram', id: 'ox', name: 'atom', element: 'O', x: 10, y: 50, w: 200, h: 200, labels: ['nucleus'], title: false },
      { type: 'el', shape: 'diagram', id: 'hy', name: 'atom', element: 'H', x: 220, y: 90, w: 130, h: 130, title: false },
      { type: 'el', shape: 'text', id: 'oxl', ref: 'ox', x: 110, y: 290, text: 'oxygen: 8 electrons', size: 20, anchor: 'middle' },
      { type: 'el', shape: 'text', id: 'hyl', ref: 'hy', x: 285, y: 250, text: 'hydrogen: 1', size: 20, anchor: 'middle' },
      seg('Oxygen has eight electrons: two close in, six in its outer shell.', [0, 'scene.board.draw', draw('ox')], [0, 'scene.board.draw', draw('oxl')], [9, 'scene.board.spotlight', ref('ox.electrons2')]),
      seg('It wants eight in that outer shell, so it shares with two hydrogen atoms.', [0, 'scene.board.spotlight_off'], [10, 'scene.board.draw', draw('hy')], [10, 'scene.board.draw', draw('hyl')]),
      { type: 'refs', refs: {} },
      { type: 'end' },
    ],
    [
      { type: 'step', index: 1, chapter: 0, title: 'The bent molecule', clear: true },
      { type: 'el', shape: 'diagram', id: 'w', name: 'molecule', formula: 'H2O', x: 30, y: 40, w: 300, h: 230, labels: ['angle'] },
      seg('Here is water. One oxygen, two hydrogens, each joined by a shared pair of electrons.', [3, 'scene.board.draw', draw('w.o1')], [5, 'scene.board.draw', draw('w.h1')], [5, 'scene.board.draw', draw('w.h2')], [9, 'scene.board.draw', draw('w.bond1')], [9, 'scene.board.draw', draw('w.bond2')]),
      seg('It is not a straight line. The angle is one hundred and four point five degrees.', [3, 'scene.board.draw', draw('w.angle')], [6, 'camera.focus', ref('w.angle')], [15, 'camera.reset']),
      seg('That bend is why water sticks to itself, and why ice floats.', [2, 'scene.pointer.trace', ref('w.o1')]),
      { type: 'refs', refs: {} },
      { type: 'recap', items: ['Oxygen shares electrons with two hydrogens.', 'Water is bent at 104.5 degrees.'] },
      { type: 'end' },
    ],
  ],
};

const fridge: Recorded = {
  match: /fridge|refrigerat/i,
  steps: [
    [
      { type: 'outline', title: 'How a Fridge Keeps Cold', subject: 'Physics', chapters: [{ title: 'Moving heat', steps: ['The loop'] }] },
      { type: 'step', index: 0, chapter: 0, title: 'The loop', clear: true },
      { type: 'el', shape: 'sketch', id: 'box', ref: 'fridge', x: 40, y: 40, w: 150, h: 260, paths: ['M8 2 H92 Q98 2 98 8 V92 Q98 98 92 98 H8 Q2 98 2 92 V8 Q2 2 8 2 Z', 'M2 34 H98', 'M10 14 V24 M10 46 V62'] },
      { type: 'el', shape: 'sketch', id: 'loop', ref: 'loop', x: 60, y: 50, w: 280, h: 250, paths: ['M14 14 h20 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 h40 V70 l6 3 l-6 3 l6 3 l-6 3 l6 3 l-6 3 V92 H40 Q20 92 20 70 V30 Q20 14 14 14'] },
      { type: 'el', shape: 'icon', id: 'cold', ref: 'inside', name: 'thermometer', x: 90, y: 150, size: 50, label: 'heat soaked up' },
      { type: 'el', shape: 'icon', id: 'hot', ref: 'coils', name: 'flame', x: 286, y: 150, size: 46, label: 'heat out' },
      { type: 'el', shape: 'icon', id: 'pump', ref: 'compressor', name: 'gear', x: 210, y: 300, size: 46, label: 'compressor' },
      { type: 'el', shape: 'label', id: 'gas', ref: 'loop', at: [250, 40], to: [160, 62], text: 'cold liquid boils' },
      seg('A fridge does not make cold. It moves heat out.', [0, 'scene.board.draw', draw('box')], [8, 'scene.board.draw', draw('loop')]),
      seg('A special liquid boils inside the walls, and boiling soaks up heat from your food.', [2, 'scene.board.draw', draw('gas')], [9, 'scene.board.draw', draw('cold')], [12, 'scene.pointer.at', ref('inside')]),
      seg('A compressor squeezes that gas, which makes it hot.', [1, 'scene.board.draw', draw('pump')], [6, 'scene.board.shade', ref('fridge')]),
      seg('The hot coils at the back give the heat to your kitchen. Then the loop starts again.', [1, 'scene.board.draw', draw('hot')], [11, 'scene.pointer.trace', ref('loop')]),
      { type: 'refs', refs: { fridge: 'the fridge', loop: 'the coolant loop', inside: 'inside the fridge', coils: 'the hot coils at the back', compressor: 'the compressor' } },
      { type: 'recap', items: ['Boiling liquid soaks up heat inside.', 'The compressor and back coils dump it outside.'] },
      { type: 'end' },
    ],
  ],
};

export const RECORDED: Recorded[] = [heartLesson, magnifier, water, fridge, ghana, projectile, meter];
