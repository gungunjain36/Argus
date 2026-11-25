import { memo } from 'react';
import { EdgeLabelRenderer, useInternalNode } from '@xyflow/react';

function center(n) {
  const p = n.internals.positionAbsolute;
  return { x: p.x + (n.measured?.width || 0) / 2, y: p.y + (n.measured?.height || 0) / 2 };
}

/**
 * One hop of Argus's investigation, drawn during a replay: a glowing line from the card it read before to the
 * card it read next, a dot that travels along it, and the step number where the hop lands.
 */
function TrailEdge({ source, target, data = {} }) {
  const s = useInternalNode(source);
  const t = useInternalNode(target);
  if (!s || !t) return null;
  const a = center(s);
  const b = center(t);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  // bow the line a little to one side, so hops that cross the case don't run straight through it
  const bow = Math.min(80, len * 0.18);
  const cx = (a.x + b.x) / 2 - (dy / len) * bow;
  const cy = (a.y + b.y) / 2 + (dx / len) * bow;
  const d = `M ${a.x},${a.y} Q ${cx},${cy} ${b.x},${b.y}`;
  const lx = 0.25 * a.x + 0.5 * cx + 0.25 * b.x;
  const ly = 0.25 * a.y + 0.5 * cy + 0.25 * b.y;
  const state = data.current ? 'is-current' : 'is-past';
  return (
    <>
      <path d={d} className={`trail-glow ${state}`} />
      <path d={d} className={`trail-line ${state}`} pathLength={1} />
      {data.current && (
        <circle r="6" className="trail-dot">
          <animateMotion dur="0.9s" fill="freeze" path={d} />
        </circle>
      )}
      <EdgeLabelRenderer>
        <div className={`trail-num ${state}`} style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}>
          {data.n}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

export default memo(TrailEdge);
