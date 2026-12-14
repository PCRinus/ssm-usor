import type { PosterTransform } from './poster-primitives';

export interface AffineMatrix {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

export const IDENTITY_MATRIX: AffineMatrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

export function multiplyMatrix(m1: AffineMatrix, m2: AffineMatrix): AffineMatrix {
  return {
    a: m1.a * m2.a + m1.c * m2.b,
    b: m1.b * m2.a + m1.d * m2.b,
    c: m1.a * m2.c + m1.c * m2.d,
    d: m1.b * m2.c + m1.d * m2.d,
    e: m1.a * m2.e + m1.c * m2.f + m1.e,
    f: m1.b * m2.e + m1.d * m2.f + m1.f,
  };
}

export function matrixFromTransform(t?: PosterTransform): AffineMatrix {
  if (!t) return IDENTITY_MATRIX;
  let m = IDENTITY_MATRIX;
  if (t.translateX || t.translateY) {
    m = multiplyMatrix(m, { a: 1, b: 0, c: 0, d: 1, e: t.translateX ?? 0, f: t.translateY ?? 0 });
  }
  if (t.rotateDeg) {
    const rad = (t.rotateDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    m = multiplyMatrix(m, { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 });
  }
  if (t.scale != null && t.scale !== 1) {
    m = multiplyMatrix(m, { a: t.scale, b: 0, c: 0, d: t.scale, e: 0, f: 0 });
  }
  return m;
}

export function applyPoint(m: AffineMatrix, x: number, y: number): { x: number; y: number } {
  return {
    x: m.a * x + m.c * y + m.e,
    y: m.b * x + m.d * y + m.f,
  };
}

export function decomposeMatrix(m: AffineMatrix): {
  tx: number;
  ty: number;
  scale: number;
  angleDeg: number;
} {
  return {
    tx: m.e,
    ty: m.f,
    scale: Math.hypot(m.a, m.b),
    angleDeg: (Math.atan2(m.b, m.a) * 180) / Math.PI,
  };
}
