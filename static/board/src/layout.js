// Places cards on the corkboard: the victim in the middle, each kind of lead in its own quadrant,
// with a little hand-pinned randomness (stable per card, so the board doesn't jump on re-render).

const SECTORS = {
  suspect: [198, 262],   // top-left
  evidence: [278, 342],  // top-right
  prior: [22, 62],       // bottom-right
  witness: [118, 160],   // bottom-left
};

const SIZE = { victim: [300, 210], default: [210, 130] };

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

function centerOffset(kind) {
  const [w, h] = SIZE[kind] || SIZE.default;
  return { x: -w / 2, y: -h / 2 };
}

/** Initial positions for every card of a freshly opened case. */
export function layoutCase(nodes) {
  const byKind = {};
  for (const n of nodes) (byKind[n.kind] ||= []).push(n);
  const placed = [];
  let order = 0;
  const victim = nodes.find((n) => n.kind === 'victim');
  if (victim) placed.push({ node: victim, x: centerOffset('victim').x, y: centerOffset('victim').y, order: order++ });

  for (const kind of ['suspect', 'evidence', 'witness', 'prior']) {
    const list = byKind[kind] || [];
    const [a0, a1] = SECTORS[kind];
    list.forEach((n, i) => {
      const t = list.length === 1 ? 0.5 : i / (list.length - 1);
      const deg = a0 + (a1 - a0) * t;
      const rad = (deg * Math.PI) / 180;
      const rx = 470 + (i % 2) * 70;
      const ry = 330 + (i % 2) * 40;
      const off = centerOffset(kind);
      placed.push({
        node: n,
        x: Math.cos(rad) * rx + off.x + jitter(n.id, 18),
        y: Math.sin(rad) * ry + off.y + jitter(`y${n.id}`, 14),
        order: order++,
      });
    });
  }
  return placed;
}

/** Positions for cards discovered by following a lead: fanned out beyond the lead's card. */
export function layoutLead(fromPos, newNodes) {
  const cx = fromPos.x + 105;
  const cy = fromPos.y + 65;
  const base = Math.atan2(cy, cx); // away from the board's center
  const spread = Math.min(2.3, 0.75 * newNodes.length);
  return newNodes.map((n, i) => {
    const t = newNodes.length === 1 ? 0 : i / (newNodes.length - 1) - 0.5;
    const ang = base + t * spread;
    const reach = 1 + (i % 2) * 0.28; // stagger alternate cards outward so they don't stack
    return {
      node: n,
      x: cx + Math.cos(ang) * 340 * reach - 105 + jitter(n.id, 12),
      y: cy + Math.sin(ang) * 250 * reach - 65 + jitter(`y${n.id}`, 10),
      order: i,
    };
  });
}
