import { Fragment, useId } from 'react';

import type { PosterElement, PosterPageDoc, PosterTransform } from './poster-primitives';

function formatTransform(t?: PosterTransform): string | undefined {
  if (!t) return undefined;
  const ops: string[] = [];
  if (t.translateX || t.translateY) {
    ops.push(`translate(${t.translateX ?? 0} ${t.translateY ?? 0})`);
  }
  if (t.rotateDeg) {
    ops.push(`rotate(${t.rotateDeg})`);
  }
  if (t.scale != null && t.scale !== 1) {
    ops.push(`scale(${t.scale})`);
  }
  return ops.length > 0 ? ops.join(' ') : undefined;
}

function renderPosterElementsReact(
  elements: readonly PosterElement[],
  prefix: string,
  clipDefs?: { id: string; x: number; y: number; w: number; h: number }[]
): React.ReactNode {
  return elements.map((el, index) => {
    const key = `${prefix}-${index}`;
    switch (el.type) {
      case 'rect':
        return (
          <rect
            key={key}
            x={el.x}
            y={el.y}
            width={el.w}
            height={el.h}
            rx={el.rx}
            fill={el.fill ?? 'none'}
            fillOpacity={el.fillOpacity}
            stroke={el.stroke}
            strokeWidth={el.strokeWidth}
            strokeDasharray={el.strokeDash?.join(' ')}
          />
        );
      case 'line':
        return (
          <line
            key={key}
            x1={el.x1}
            y1={el.y1}
            x2={el.x2}
            y2={el.y2}
            stroke={el.stroke}
            strokeWidth={el.strokeWidth}
            strokeLinecap={el.strokeLinecap}
            strokeDasharray={el.strokeDash?.join(' ')}
            opacity={el.opacity}
          />
        );
      case 'polyline':
        return (
          <polyline
            key={key}
            points={el.points.map(([x, y]) => `${x},${y}`).join(' ')}
            fill="none"
            stroke={el.stroke}
            strokeWidth={el.strokeWidth}
            strokeLinecap={el.strokeLinecap}
            strokeLinejoin={el.strokeLinejoin}
            strokeDasharray={el.strokeDash?.join(' ')}
          />
        );
      case 'polygon':
        return (
          <polygon
            key={key}
            points={el.points.map(([x, y]) => `${x},${y}`).join(' ')}
            fill={el.fill ?? 'none'}
            fillOpacity={el.fillOpacity}
            stroke={el.stroke}
            strokeWidth={el.strokeWidth}
            strokeLinejoin={el.strokeLinejoin}
            strokeDasharray={el.strokeDash?.join(' ')}
          />
        );
      case 'circle':
        return (
          <circle
            key={key}
            cx={el.cx}
            cy={el.cy}
            r={el.r}
            fill={el.fill ?? 'none'}
            fillOpacity={el.fillOpacity}
            stroke={el.stroke}
            strokeWidth={el.strokeWidth}
            strokeDasharray={el.strokeDash?.join(' ')}
          />
        );
      case 'path':
        return (
          <path
            key={key}
            d={el.d}
            fill={el.fill ?? 'none'}
            fillOpacity={el.fillOpacity}
            stroke={el.stroke}
            strokeWidth={el.strokeWidth}
            strokeLinecap={el.strokeLinecap}
            strokeLinejoin={el.strokeLinejoin}
            strokeDasharray={el.strokeDash?.join(' ')}
          />
        );
      case 'text':
        return (
          <text
            key={key}
            x={el.x}
            y={el.y}
            fontFamily="Liberation Sans, Arial, Inter, sans-serif"
            fontSize={el.fontSizeMm}
            fontWeight={el.fontWeight === 'bold' ? 700 : 400}
            fill={el.fill}
            textAnchor={el.anchor}
          >
            {el.text}
          </text>
        );
      case 'group': {
        let clipPath: string | undefined;
        if (el.clipRect && clipDefs) {
          const clipId = `${prefix}-clip-${clipDefs.length}`;
          clipDefs.push({ id: clipId, ...el.clipRect });
          clipPath = `url(#${clipId})`;
        }
        return (
          <g key={key} transform={formatTransform(el.transform)} clipPath={clipPath}>
            {renderPosterElementsReact(el.children, key, clipDefs)}
          </g>
        );
      }
    }
  });
}

export function PosterElementsSvg({
  elements,
  prefix = 'el',
}: {
  elements: readonly PosterElement[];
  prefix?: string;
}) {
  const uid = useId().replaceAll(':', '');
  const clipDefs: { id: string; x: number; y: number; w: number; h: number }[] = [];
  const rendered = renderPosterElementsReact(elements, `${prefix}-${uid}`, clipDefs);
  return (
    <Fragment>
      {clipDefs.length > 0 && (
        <defs>
          {clipDefs.map((clip) => (
            <clipPath key={clip.id} id={clip.id}>
              <rect x={clip.x} y={clip.y} width={clip.w} height={clip.h} />
            </clipPath>
          ))}
        </defs>
      )}
      {rendered}
    </Fragment>
  );
}

export interface PosterPreviewSvgProps {
  page: PosterPageDoc;
  className?: string;
}

export function PosterPreviewSvg({ page, className }: PosterPreviewSvgProps) {
  const uid = useId().replaceAll(':', '');
  const clipDefs: { id: string; x: number; y: number; w: number; h: number }[] = [];
  const rendered = renderPosterElementsReact(page.elements, uid, clipDefs);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${page.widthMm} ${page.heightMm}`}
      className={className}
      // The plan prints who approved it.
      data-replay-mask=""
      role="img"
      aria-label={
        page.postingPointLabel
          ? `Previzualizare plan de evacuare — ${page.postingPointLabel}`
          : 'Previzualizare plan de evacuare'
      }
    >
      {clipDefs.length > 0 && (
        <defs>
          {clipDefs.map((clip) => (
            <clipPath key={clip.id} id={clip.id}>
              <rect x={clip.x} y={clip.y} width={clip.w} height={clip.h} />
            </clipPath>
          ))}
        </defs>
      )}
      <Fragment>{rendered}</Fragment>
    </svg>
  );
}
