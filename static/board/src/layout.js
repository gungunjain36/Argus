// Places cards on the board: the case in the middle and each kind of lead in its own zone around it.

const SIZE = { victim: [360, 250], suspect: [220, 112], prior: [240, 168], default: [240, 150] };

const sizeOf = (kind) => SIZE[kind] || SIZE.default;

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

export function jitter(id, spread) {
  return (hash(id) - 0.5) * 2 * spread;
}

export function rotationFor(id) {
  return jitter(`r${id}`, 3.2);
}

// ---------- Zones ----------
// The case sits in the middle. People stand to its left, evidence to its right, related tickets below it and
// past cases along the bottom. Slots fill from the middle outward, so a zone with two cards still looks centred.

const CENTER_OUT = [1, 2, 0, 3];
const PITCH_GAP = 24;
const [VW, VH] = SIZE.victim;
const ZONE_GAP = 150;

/**
 * The top-left corner of slot `i` in the zone for `kind`. People and evidence stand in columns of four either
 * side of the case; related tickets, then past cases, sit in rows of two beneath it, between those columns.
 * `rowsAbove` = rows of related tickets, to know where past cases start.
 */
function slot(kind, i, rowsAbove = 1) {
  const [w, h] = sizeOf(kind);
  const rowPitch = h + PITCH_GAP;
  const colPitch = w + 32;
  if (kind === 'suspect' || kind === 'evidence') {
    const col = Math.floor(i / 4);
    const row = CENTER_OUT[i % 4];
    const top = -(4 * rowPitch - PITCH_GAP) / 2;
    const x = kind === 'suspect' ? -VW / 2 - ZONE_GAP - w - col * colPitch : VW / 2 + ZONE_GAP + col * colPitch;
    return { x, y: top + row * rowPitch };
  }
  const r = Math.floor(i / 2);
  const c = i % 2;
  const left = -(2 * colPitch - 32) / 2;
  const witnessTop = VH / 2 + 100;
  const witnessPitch = sizeOf('witness')[1] + PITCH_GAP;
  const top = kind === 'prior' ? witnessTop + rowsAbove * witnessPitch + 80 : witnessTop;
  return { x: left + c * colPitch, y: top + r * rowPitch };
}

const ZONE_OF = { suspect: 'suspect', evidence: 'evidence', witness: 'witness', prior: 'prior' };
const zoneOf = (n) => ZONE_OF[n.kind] || 'evidence';

/** Initial positions for every card of a freshly opened case. */
export function layoutCase(nodes) {
  const placed = [];
  let order = 0;
  const victim = nodes.find((n) => n.kind === 'victim');
  if (victim) placed.push({ node: victim, x: -VW / 2, y: -VH / 2, order: order++ });
  const counts = {};
  const witnesses = nodes.filter((n) => n.kind !== 'victim' && zoneOf(n) === 'witness').length;
  const rows = Math.max(1, Math.ceil(witnesses / 2));
  for (const kind of ['suspect', 'evidence', 'witness', 'prior']) {
    for (const n of nodes) {
      if (n.kind === 'victim' || zoneOf(n) !== kind) continue;
      const i = (counts[kind] = (counts[kind] || 0) + 1) - 1;
      placed.push({ node: n, ...slot(kind, i, rows), order: order++ });
    }
  }
  return placed;
}

/** The frame around each zone, from where its cards are now. `cards` is [{ kind, x, y, w, h }]. */
export const ZONE_LABEL = { suspect: 'People', evidence: 'Evidence', witness: 'Related tickets', prior: 'Past cases' };
export function zoneFrames(cards, pad = 20, head = 34) {
  const box = {};
  for (const c of cards) {
    if (c.kind === 'victim') continue;
    const k = ZONE_OF[c.kind] || 'evidence';
    const b = (box[k] ||= { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, count: 0 });
    b.x0 = Math.min(b.x0, c.x);
    b.y0 = Math.min(b.y0, c.y);
    b.x1 = Math.max(b.x1, c.x + c.w);
    b.y1 = Math.max(b.y1, c.y + c.h);
    b.count += 1;
  }
  return Object.entries(box).map(([kind, b]) => ({
    kind,
    label: ZONE_LABEL[kind],
    count: b.count,
    x: b.x0 - pad,
    y: b.y0 - pad - head,
    w: b.x1 - b.x0 + pad * 2,
    h: b.y1 - b.y0 + pad * 2 + head,
  }));
}

export { sizeOf };
