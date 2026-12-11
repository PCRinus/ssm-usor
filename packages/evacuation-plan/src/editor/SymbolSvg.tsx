import type { EvacuationSymbolKind } from '../schema';
import { SYMBOL_BY_KIND, type VectorPrimitive } from '../symbols';

export function VectorPrimitivesGroup({
  primitives,
  size,
  centered = false,
}: {
  primitives: readonly VectorPrimitive[];
  size: number;
  centered?: boolean;
}) {
  const scale = size / 100;
  const offset = centered ? -size / 2 : 0;
  return (
    <g transform={`translate(${offset}, ${offset}) scale(${scale})`}>
      {primitives.map((prim, idx) => {
        switch (prim.type) {
          case 'rect':
            return (
              <rect
                key={idx}
                x={prim.x}
                y={prim.y}
                width={prim.width}
                height={prim.height}
                rx={prim.rx}
                fill={prim.fill ?? 'none'}
                fillOpacity={prim.fillOpacity}
                stroke={prim.stroke}
                strokeWidth={prim.strokeWidth}
                strokeDasharray={prim.strokeDasharray?.join(' ')}
              />
            );
          case 'circle':
            return (
              <circle
                key={idx}
                cx={prim.cx}
                cy={prim.cy}
                r={prim.r}
                fill={prim.fill ?? 'none'}
                fillOpacity={prim.fillOpacity}
                stroke={prim.stroke}
                strokeWidth={prim.strokeWidth}
              />
            );
          case 'line':
            return (
              <line
                key={idx}
                x1={prim.x1}
                y1={prim.y1}
                x2={prim.x2}
                y2={prim.y2}
                stroke={prim.stroke}
                strokeWidth={prim.strokeWidth}
                strokeLinecap={prim.strokeLinecap}
                strokeDasharray={prim.strokeDasharray?.join(' ')}
              />
            );
          case 'polygon':
            return (
              <polygon
                key={idx}
                points={prim.points.map(([x, y]) => `${x},${y}`).join(' ')}
                fill={prim.fill ?? 'none'}
                stroke={prim.stroke}
                strokeWidth={prim.strokeWidth}
                strokeLinejoin={prim.strokeLinejoin}
              />
            );
          case 'polyline':
            return (
              <polyline
                key={idx}
                points={prim.points.map(([x, y]) => `${x},${y}`).join(' ')}
                fill={prim.fill ?? 'none'}
                stroke={prim.stroke}
                strokeWidth={prim.strokeWidth}
                strokeLinecap={prim.strokeLinecap}
                strokeLinejoin={prim.strokeLinejoin}
                strokeDasharray={prim.strokeDasharray?.join(' ')}
              />
            );
          case 'path':
            return (
              <path
                key={idx}
                d={prim.d}
                fill={prim.fill ?? 'none'}
                stroke={prim.stroke}
                strokeWidth={prim.strokeWidth}
                strokeLinecap={prim.strokeLinecap}
                strokeLinejoin={prim.strokeLinejoin}
              />
            );
          case 'text':
            return (
              <text
                key={idx}
                x={prim.x}
                y={prim.y}
                fontSize={prim.fontSize}
                fontWeight={prim.fontWeight === 'bold' ? 700 : 400}
                fill={prim.fill}
                textAnchor={prim.anchor}
                fontFamily="Liberation Sans, Arial, Inter, sans-serif"
              >
                {prim.text}
              </text>
            );
        }
      })}
    </g>
  );
}

export function SymbolIconSvg({ kind, size = 24 }: { kind: EvacuationSymbolKind; size?: number }) {
  const def = SYMBOL_BY_KIND[kind];
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <VectorPrimitivesGroup primitives={def.svgPrimitives} size={100} />
    </svg>
  );
}
