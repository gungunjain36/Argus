// Places cards on the corkboard: the victim in the middle, each kind of lead in its own quadrant,
// with a little hand-pinned randomness (stable per card, so the board doesn't jump on re-render).

const SECTORS = {
  suspect: [198, 262],   // top-left
  evidence: [278, 342],  // top-right
  prior: [22, 62],       // bottom-right
  witness: [118, 160],   // bottom-left
};

const SIZE = { victim: [300, 175], suspect: [180, 204], prior: [230, 148], default: [230, 114] };
const GAP = 22;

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

function centerOffset(kind) {
  const [w, h] = sizeOf(kind);
  return { x: -w / 2, y: -h / 2 };
}

/**
 * Nudges cards apart until no two overlap. `fixed` cards (already on the board, or the victim) never move.
 * Each pass pushes overlapping pairs apart along the axis where they overlap least.
 */
export function resolveOverlaps(placed, fixed = []) {
  const box = (p) => {
    const [w, h] = sizeOf(p.node.kind);
    return { x: p.x, y: p.y, w, h };
  };
  const movable = placed.map((p) => ({ p, b: box(p), fixed: false }));
  const all = [...fixed.map((p) => ({ p, b: box(p), fixed: true })), ...movable];
  for (let pass = 0; pass < 60; pass++) {
    let moved = false;
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i];
        const c = all[j];
        if (a.fixed && c.fixed) continue;
        const ox = Math.min(a.b.x + a.b.w, c.b.x + c.b.w) - Math.max(a.b.x, c.b.x) + GAP;
        const oy = Math.min(a.b.y + a.b.h, c.b.y + c.b.h) - Math.max(a.b.y, c.b.y) + GAP;
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        const dx = c.b.x + c.b.w / 2 - (a.b.x + a.b.w / 2) || 1;
        const dy = c.b.y + c.b.h / 2 - (a.b.y + a.b.h / 2) || 1;
        const share = a.fixed ? [0, 1] : c.fixed ? [1, 0] : [0.5, 0.5];
        if (ox < oy) {
          const push = ox * Math.sign(dx);
          a.b.x -= push * share[0];
          c.b.x += push * share[1];
        } else {
          const push = oy * Math.sign(dy);
          a.b.y -= push * share[0];
          c.b.y += push * share[1];
        }
      }
    }
    if (!moved) break;
  }
  return movable.map(({ p, b }) => ({ ...p, x: b.x, y: b.y }));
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
  const [victimPlaced, ...rest] = victim ? placed : [null, ...placed];
  return victimPlaced ? [victimPlaced, ...resolveOverlaps(rest, [victimPlaced])] : resolveOverlaps(rest);
}

/**
 * Positions for cards discovered by following a lead: fanned out beyond the lead's card.
 * `existing` is [{ node, x, y }] for cards already on the board, which the new cards steer around.
 */
export function layoutLead(fromPos, newNodes, existing = []) {
  const cx = fromPos.x + 115;
  const cy = fromPos.y + 63;
  const base = Math.atan2(cy, cx); // away from the board's center
  const spread = Math.min(2.3, 0.75 * newNodes.length);
  const fanned = newNodes.map((n, i) => {
    const t = newNodes.length === 1 ? 0 : i / (newNodes.length - 1) - 0.5;
    const ang = base + t * spread;
    const reach = 1 + (i % 2) * 0.28; // stagger alternate cards outward so they don't stack
    return {
      node: n,
      x: cx + Math.cos(ang) * 360 * reach - 115 + jitter(n.id, 12),
      y: cy + Math.sin(ang) * 250 * reach - 63 + jitter(`y${n.id}`, 10),
      order: i,
    };
  });
  return resolveOverlaps(fanned, existing);
}
