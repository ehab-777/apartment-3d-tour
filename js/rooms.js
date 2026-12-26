// Floor plan data (meters). x: 0..12 west→east, z: 0..10 north→south.
export const H = 3.0;          // ceiling height
export const DOOR_H = 2.2;

export const ROOMS = [
  { id: 'living',  name: 'المعيشة والطعام',     short: 'المعيشة',      x0: 0,   x1: 7.5, z0: 5,   z1: 10,
    view: { x: 6.6, z: 5.5, tx: 1.6, tz: 9.0 } },
  { id: 'kitchen', name: 'المطبخ المفتوح',      short: 'المطبخ',       x0: 7.5, x1: 12,  z0: 5,   z1: 10,
    view: { x: 7.9, z: 5.5, tx: 11.2, tz: 8.6 } },
  { id: 'master',  name: 'غرفة النوم الرئيسية', short: 'النوم الرئيسية', x0: 7.5, x1: 12,  z0: 0,   z1: 3.8,
    view: { x: 8.75, z: 0.72, tx: 11.3, tz: 2.55, pitch: -0.12 } },
  { id: 'ensuite', name: 'دورة مياه الماستر',   short: 'حمام الماستر', x0: 4,   x1: 7.5, z0: 0,   z1: 1.9,
    view: { x: 7.18, z: 1.0, tx: 4.7, tz: 1.3, pitch: -0.2 } },
  { id: 'bed2',    name: 'غرفة النوم الثانية',  short: 'النوم الثانية', x0: 0,   x1: 4,   z0: 0,   z1: 3.8,
    view: { x: 3.3, z: 3.3, tx: 0.9, tz: 1.0 } },
  { id: 'guest',   name: 'دورة مياه الضيوف',    short: 'حمام الضيوف',  x0: 4,   x1: 7.5, z0: 1.9, z1: 3.8,
    view: { x: 6.8, z: 3.4, tx: 4.6, tz: 2.3, pitch: -0.2 } },
  { id: 'corridor',name: 'الممر والمدخل',       short: 'المدخل',       x0: 0,   x1: 12,  z0: 3.8, z1: 5,
    view: { x: 0.75, z: 4.45, tx: 6.5, tz: 8.6 } },
];
for (const r of ROOMS) r.area = +((r.x1 - r.x0) * (r.z1 - r.z0)).toFixed(2);

export function roomAt(x, z) {
  // corridor checked last so the shared edge belongs to rooms
  let best = null;
  for (const r of ROOMS) {
    if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) { best = r; if (r.id !== 'corridor') return r; }
  }
  return best;
}

const win = (a, b, bottom, top) => ({ a, b, bottom, top, kind: 'window' });
const door = (a, b, opt = {}) => ({ a, b, bottom: 0, top: DOOR_H, kind: 'door', ...opt });

// axis 'x' = wall runs along x at z = at;  axis 'z' = wall runs along z at x = at
// side: which side the room interior is on for exterior walls (+1 / -1), 0 = both (interior wall)
export const WALLS = [
  // exterior
  { axis: 'x', at: -0.1, from: -0.2, to: 12.2, t: 0.2, side: +1, ext: true,
    open: [win(1.0, 3.0, 0.9, 2.4), win(6.0, 7.0, 1.7, 2.3), win(8.6, 11.0, 0.9, 2.4)] },
  { axis: 'x', at: 10.1, from: -0.2, to: 12.2, t: 0.2, side: -1, ext: true,
    open: [win(0.6, 7.0, 0.25, 2.7), win(7.9, 10.6, 0.25, 2.7)] },
  { axis: 'z', at: -0.1, from: 0, to: 10, t: 0.2, side: +1, ext: true,
    open: [door(3.95, 4.9, { closed: true, entry: true })] },
  { axis: 'z', at: 12.1, from: 0, to: 10, t: 0.2, side: -1, ext: true, open: [] },
  // interior partitions
  { axis: 'x', at: 3.8, from: 0, to: 12, t: 0.12, side: 0,
    open: [door(2.85, 3.75, { swing: -1, hinge: 'b' }), door(6.45, 7.25, { swing: -1, hinge: 'b' }),
           door(9.2, 10.1, { swing: -1, hinge: 'b' })] },
  { axis: 'z', at: 4, from: 0, to: 3.8, t: 0.12, side: 0, open: [] },
  { axis: 'z', at: 7.5, from: 0, to: 3.8, t: 0.12, side: 0, open: [door(0.6, 1.4, { swing: +1, hinge: 'a' })] },
  { axis: 'x', at: 1.9, from: 4, to: 7.5, t: 0.12, side: 0, open: [] },
  // short structural stub framing the entrance
  { axis: 'x', at: 5, from: 0, to: 0.9, t: 0.12, side: 0, open: [] },
];
