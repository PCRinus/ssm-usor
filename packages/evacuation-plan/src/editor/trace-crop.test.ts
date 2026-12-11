import { describe, expect, it } from 'vitest';

import {
  clampTraceCrop,
  DEFAULT_TRACE_CROP,
  FULL_TRACE_CROP,
  isFullTraceCrop,
  MIN_CROP_SIZE,
  moveTraceCrop,
  resizeTraceCrop,
  rotateTraceCrop,
  stepTraceRotation,
} from './trace-crop';

describe('trace-crop normalized geometry', () => {
  it('detects full crop and clamps out-of-bounds rectangles', () => {
    expect(isFullTraceCrop(FULL_TRACE_CROP)).toBe(true);
    expect(isFullTraceCrop(DEFAULT_TRACE_CROP)).toBe(false);

    expect(clampTraceCrop({ x: -0.2, y: 0.95, w: 0.5, h: 0.4 })).toEqual({
      x: 0,
      y: 0.6,
      w: 0.5,
      h: 0.4,
    });
    expect(clampTraceCrop({ x: 0.5, y: 0.5, w: 0.01, h: 0.02 })).toEqual({
      x: 0.5,
      y: 0.5,
      w: MIN_CROP_SIZE,
      h: MIN_CROP_SIZE,
    });
  });

  it('moves crop rectangle within [0..1] bounds without changing size', () => {
    const start = { x: 0.2, y: 0.25, w: 0.5, h: 0.4 };
    const moved = moveTraceCrop(start, 0.1, -0.1);
    expect(moved.x).toBeCloseTo(0.3, 6);
    expect(moved.y).toBeCloseTo(0.15, 6);
    expect(moved.w).toBeCloseTo(0.5, 6);
    expect(moved.h).toBeCloseTo(0.4, 6);
    expect(moveTraceCrop(start, 0.9, 0.9)).toEqual({ x: 0.5, y: 0.6, w: 0.5, h: 0.4 });
    expect(moveTraceCrop(start, -0.9, -0.9)).toEqual({ x: 0, y: 0, w: 0.5, h: 0.4 });
  });

  it('resizes from corners and edges while honoring minimum crop size', () => {
    const start = { x: 0.2, y: 0.2, w: 0.6, h: 0.5 };

    const nw = resizeTraceCrop(start, 'nw', 0.1, 0.05);
    expect(nw.x).toBeCloseTo(0.3, 6);
    expect(nw.y).toBeCloseTo(0.25, 6);
    expect(nw.w).toBeCloseTo(0.5, 6);
    expect(nw.h).toBeCloseTo(0.45, 6);

    const se = resizeTraceCrop(start, 'se', -0.9, -0.9);
    expect(se.x).toBeCloseTo(0.2, 6);
    expect(se.y).toBeCloseTo(0.2, 6);
    expect(se.w).toBeCloseTo(MIN_CROP_SIZE, 6);
    expect(se.h).toBeCloseTo(MIN_CROP_SIZE, 6);

    const top = resizeTraceCrop(start, 'n', 0.4, 0.1);
    expect(top.x).toBeCloseTo(0.2, 6);
    expect(top.w).toBeCloseTo(0.6, 6);
    expect(top.y).toBeCloseTo(0.3, 6);
    expect(top.h).toBeCloseTo(0.4, 6);

    const right = resizeTraceCrop(start, 'e', 0.5, 0.3);
    expect(right.x).toBeCloseTo(0.2, 6);
    expect(right.y).toBeCloseTo(0.2, 6);
    expect(right.w).toBeCloseTo(0.8, 6);
    expect(right.h).toBeCloseTo(0.5, 6);
  });

  it('rotates 90° clockwise and counter-clockwise as exact inverses', () => {
    expect(stepTraceRotation(0, 'cw')).toBe(90);
    expect(stepTraceRotation(270, 'cw')).toBe(0);
    expect(stepTraceRotation(0, 'ccw')).toBe(270);

    const start = { x: 0.15, y: 0.25, w: 0.55, h: 0.35 };
    const cw = rotateTraceCrop(start, 'cw');
    expect(cw.x).toBeCloseTo(0.4, 6);
    expect(cw.y).toBeCloseTo(0.15, 6);
    expect(cw.w).toBeCloseTo(0.35, 6);
    expect(cw.h).toBeCloseTo(0.55, 6);

    const back = rotateTraceCrop(cw, 'ccw');
    expect(back.x).toBeCloseTo(start.x, 6);
    expect(back.y).toBeCloseTo(start.y, 6);
    expect(back.w).toBeCloseTo(start.w, 6);
    expect(back.h).toBeCloseTo(start.h, 6);
  });
});
