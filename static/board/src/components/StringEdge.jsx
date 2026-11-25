import { memo } from 'react';
import { BaseEdge, EdgeLabelRenderer } from '@xyflow/react';

/** Red yarn between two pins: a sagging curve that draws itself in, with a paper tag on hover/focus. */
function StringEdge({ id, sourceX, sourceY, targetX, targetY, data = {} }) {
  const dx = targetX - sourceX;
  const dy = targetY - sourceY;
  const dist = Math.hypot(dx, dy);
  const sag = Math.min(90, dist * 0.14);
  const mx = (sourceX + targetX) / 2;
  const my = (sourceY + targetY) / 2 + sag;
  const path = `M ${sourceX},${sourceY} Q ${mx},${my} ${targetX},${targetY}`;
  // point on the quadratic curve at t = 0.5
  const lx = 0.25 * sourceX + 0.5 * mx + 0.25 * targetX;
  const ly = 0.25 * sourceY + 0.5 * my + 0.25 * targetY;
  const state = data.dimmed ? 'is-dimmed' : data.focused ? 'is-focused' : data.quiet ? 'is-quiet' : '';

  return (
    <>
      <path d={path} className={`yarn-shadow ${state}`} />
      <BaseEdge
        id={id}
        path={path}
        className={`yarn ${state}`}
        style={{ animationDelay: `${data.delay || 0}s` }}
        pathLength={1}
      />
      {/* a soft light that travels along the strings that matter */}
      {data.focused && <path d={path} className="yarn-flow" />}
      {data.relation && (
        <EdgeLabelRenderer>
          <div
            className={`yarn-tag ${data.focused ? 'is-shown' : ''}`}
            style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}
          >
            {data.relation}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const edgeTypes = { string: memo(StringEdge) };
