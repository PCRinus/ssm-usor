import { posterRotationForFacing } from './geometry';
import { buildIso23601Elements } from './layouts/iso-23601';
import { buildPvcInsertElements } from './layouts/pvc-insert';
import { buildRomanian3ColElements } from './layouts/romanian-3col';
import {
  type BuildPosterOptions,
  PAPER_DIMENSIONS_MM,
  type PosterElement,
  type PosterPageDoc,
} from './poster-primitives';
import type { EvacuationPlanScene, EvacuationPostingPoint } from './schema';

export type {
  BuildPosterOptions,
  PosterClipRect,
  PosterElement,
  PosterPageDoc,
  PosterSignTag,
  PosterTransform,
} from './poster-primitives';
export {
  PAPER_DIMENSIONS_MM,
  renderPosterPageToSvgString,
  vectorPrimitivesToPosterElements,
  wrapTextLines,
} from './poster-primitives';

export function buildPosterPages(
  plan: EvacuationPlanScene,
  options: BuildPosterOptions = {}
): PosterPageDoc[] {
  const { widthMm, heightMm } = PAPER_DIMENSIONS_MM[plan.meta.paperFormat];
  const colophonText = options.colophonText ?? null;

  let targetPins: (EvacuationPostingPoint | null)[];
  if (options.postingPointId) {
    const found = plan.postingPoints.find((p) => p.id === options.postingPointId) ?? null;
    targetPins = [found];
  } else if (plan.postingPoints.length > 0) {
    const cap =
      options.maxPostingPoints != null && options.maxPostingPoints > 0
        ? options.maxPostingPoints
        : plan.postingPoints.length;
    targetPins = plan.postingPoints.slice(0, cap);
  } else {
    targetPins = [null];
  }

  return targetPins.map((pin) => {
    const rotationDeg = pin ? posterRotationForFacing(pin.facing) : 0;
    let elements: PosterElement[];
    switch (plan.meta.layout) {
      case 'iso_23601':
        elements = buildIso23601Elements(plan, widthMm, heightMm, pin, rotationDeg, colophonText);
        break;
      case 'pvc_insert':
        elements = buildPvcInsertElements(plan, widthMm, heightMm, pin, rotationDeg, colophonText);
        break;
      case 'romanian_3col':
      default:
        elements = buildRomanian3ColElements(
          plan,
          widthMm,
          heightMm,
          pin,
          rotationDeg,
          colophonText
        );
        break;
    }

    return {
      widthMm,
      heightMm,
      paperFormat: plan.meta.paperFormat,
      postingPointId: pin?.id ?? null,
      postingPointLabel: pin?.label ?? null,
      rotationDeg,
      elements,
    };
  });
}
