import { describe, expect, it } from 'vitest';
import {
  computeAdaptiveGroupLayout,
  computeBalancedPeoplePerRow,
  type GroupCardMetrics,
} from './adaptiveGroupLayout.js';

describe('computeAdaptiveGroupLayout', () => {
  it('handles empty input gracefully', () => {
    const res = computeAdaptiveGroupLayout({
      items: [],
      containerWidth: 1480,
      containerHeight: 560,
    });
    expect(res.rows).toEqual([]);
    expect(res.scale).toBe(1);
    expect(res.scaledWidth).toBe(0);
    expect(res.scaledHeight).toBe(0);
  });

  it('keeps 3 groups on one horizontal row and scales them up uniformly to use full width', () => {
    // Mirrors the Lunch Room TV screenshot: 3 groups (3, 4, 4 clients) at canonical lg base size
    const items: GroupCardMetrics[] = [
      { width: 488, height: 492 },
      { width: 642, height: 492 },
      { width: 642, height: 492 },
    ];
    const res = computeAdaptiveGroupLayout({
      items,
      containerWidth: 1480,
      containerHeight: 560,
      gapX: 24,
      gapY: 24,
    });

    expect(res.rows).toEqual([[0, 1, 2]]);
    // 488 + 24 + 642 + 24 + 642 = 1820 -> 1478 / 1820 ≈ 0.812
    expect(res.scale).toBeGreaterThan(0.8);
    expect(res.scale).toBeLessThanOrEqual(0.82);
    expect(res.scaledWidth).toBeLessThanOrEqual(1480);
    expect(res.scaledHeight).toBeLessThanOrEqual(560);
  });

  it('scales 1 or 2 groups up generously within maxScale without wasting height', () => {
    const twoGroups: GroupCardMetrics[] = [
      { width: 488, height: 492 },
      { width: 488, height: 492 },
    ];
    const res = computeAdaptiveGroupLayout({
      items: twoGroups,
      containerWidth: 1480,
      containerHeight: 560,
      gapX: 24,
      gapY: 24,
      maxScale: 1.25,
    });

    expect(res.rows).toEqual([[0, 1]]);
    // Height is the limiting factor: 558 / 492 ≈ 1.134
    expect(res.scale).toBeGreaterThan(1.1);
    expect(res.scale).toBeLessThanOrEqual(1.15);
    expect(res.scaledHeight).toBeLessThanOrEqual(560);
  });

  it('wraps 6 groups into 2 balanced rows (3 + 3) when single-row becomes cramped and vertical space is available', () => {
    const sixGroups: GroupCardMetrics[] = Array.from({ length: 6 }, () => ({
      width: 488,
      height: 492,
    }));
    const res = computeAdaptiveGroupLayout({
      items: sixGroups,
      containerWidth: 1480,
      containerHeight: 560,
      gapX: 24,
      gapY: 24,
    });

    expect(res.rows).toEqual([
      [0, 1, 2],
      [3, 4, 5],
    ]);
    // 2 rows yields ~0.553 vs 1 row ~0.484 (+14% larger cards!)
    expect(res.scale).toBeGreaterThan(0.54);
    expect(res.scaledWidth).toBeLessThanOrEqual(1480);
    expect(res.scaledHeight).toBeLessThanOrEqual(560);
  });

  it('wraps 5 wide groups into top-heavy 3 + 2 rows rather than bottom-heavy 2 + 3', () => {
    const fiveWideGroups: GroupCardMetrics[] = Array.from({ length: 5 }, () => ({
      width: 642,
      height: 492,
    }));
    const res = computeAdaptiveGroupLayout({
      items: fiveWideGroups,
      containerWidth: 1480,
      containerHeight: 560,
      gapX: 24,
      gapY: 24,
    });

    expect(res.rows).toEqual([
      [0, 1, 2],
      [3, 4],
    ]);
    expect(res.scale).toBeGreaterThan(0.54);
    expect(res.scaledWidth).toBeLessThanOrEqual(1480);
    expect(res.scaledHeight).toBeLessThanOrEqual(560);
  });

  it('keeps a single row when vertical space is too tight for wrapping to help', () => {
    // Short secondary panel in a two-activity TV view (e.g. 1480 x 260)
    const sixGroups: GroupCardMetrics[] = Array.from({ length: 6 }, () => ({
      width: 488,
      height: 492,
    }));
    const res = computeAdaptiveGroupLayout({
      items: sixGroups,
      containerWidth: 1480,
      containerHeight: 260,
      gapX: 24,
      gapY: 24,
    });

    // 1 row gives ~0.484; 2 rows would drop to 258/1008 = 0.255 -> stay 1 row!
    expect(res.rows).toEqual([[0, 1, 2, 3, 4, 5]]);
    expect(res.scale).toBeGreaterThan(0.47);
    expect(res.scaledWidth).toBeLessThanOrEqual(1480);
    expect(res.scaledHeight).toBeLessThanOrEqual(260);
  });

  it('wraps into 3 rows for 12 groups in a tall focus viewport', () => {
    const twelveGroups: GroupCardMetrics[] = Array.from({ length: 12 }, () => ({
      width: 488,
      height: 492,
    }));
    const res = computeAdaptiveGroupLayout({
      items: twelveGroups,
      containerWidth: 1480,
      containerHeight: 850,
      gapX: 24,
      gapY: 24,
    });

    expect(res.rows).toEqual([
      [0, 1, 2, 3],
      [4, 5, 6, 7],
      [8, 9, 10, 11],
    ]);
    expect(res.scale).toBeGreaterThan(0.54);
    expect(res.scaledWidth).toBeLessThanOrEqual(1480);
    expect(res.scaledHeight).toBeLessThanOrEqual(850);
  });

  it('does not needlessly wrap 3 groups into 2+1 on a tall panel when gain is negligible', () => {
    const items: GroupCardMetrics[] = [
      { width: 488, height: 492 },
      { width: 642, height: 492 },
      { width: 642, height: 492 },
    ];
    const res = computeAdaptiveGroupLayout({
      items,
      containerWidth: 1480,
      containerHeight: 820,
      gapX: 24,
      gapY: 24,
    });

    // 1 row = 0.812, 2 rows = 0.811 -> stay 1 crisp horizontal row
    expect(res.rows).toEqual([[0, 1, 2]]);
  });

  it('balances asymmetric card widths across rows while preserving order', () => {
    // 1 very wide card + 3 narrow cards in a tall viewport
    const items: GroupCardMetrics[] = [
      { width: 700, height: 492 },
      { width: 300, height: 492 },
      { width: 300, height: 492 },
      { width: 300, height: 492 },
    ];
    const res = computeAdaptiveGroupLayout({
      items,
      containerWidth: 1000,
      containerHeight: 820,
      gapX: 24,
      gapY: 24,
    });

    // 1 row width = 1672 (scale 0.597)
    // 2 rows: [0] (700) + [1,2,3] (948) -> maxW 948 (scale 0.811) vs [0,1] (1024) + [2,3] (624)
    expect(res.rows).toEqual([[0], [1, 2, 3]]);
    expect(res.scale).toBeGreaterThan(0.8);
  });

  it('wraps cleanly in auto-height mode when single row falls below readable target', () => {
    const sixGroups: GroupCardMetrics[] = Array.from({ length: 6 }, () => ({
      width: 488,
      height: 492,
    }));
    const res = computeAdaptiveGroupLayout({
      items: sixGroups,
      containerWidth: 1200,
      containerHeight: null,
      gapX: 24,
      gapY: 24,
      maxScale: 0.9,
      autoWrapTargetScale: 0.65,
    });

    // 1 row width = 3048 -> scale 0.393 (< 0.65)
    // 2 rows (3+3) width = 1512 -> scale 0.792 (>= 0.65)
    expect(res.rows).toEqual([
      [0, 1, 2],
      [3, 4, 5],
    ]);
    expect(res.scale).toBeGreaterThan(0.75);
    expect(res.scaledWidth).toBeLessThanOrEqual(1200);
  });

  it('uses ~1-picture-width default inter-group spacing while scaling 3 groups cleanly and wrapping 6 groups', () => {
    const threeGroups: GroupCardMetrics[] = [
      { width: 488, height: 512 },
      { width: 642, height: 512 },
      { width: 642, height: 512 },
    ];
    const singleRow = computeAdaptiveGroupLayout({
      items: threeGroups,
      containerWidth: 1480,
      containerHeight: 583,
    });
    expect(singleRow.rows).toEqual([[0, 1, 2]]);
    // 488 + 112 + 642 + 112 + 642 = 1996 -> scale ≈ 0.74
    expect(singleRow.scale).toBeGreaterThan(0.73);
    expect(singleRow.scale).toBeLessThanOrEqual(0.75);
    expect(singleRow.scaledWidth).toBeLessThanOrEqual(1480);

    const sixGroups: GroupCardMetrics[] = Array.from({ length: 6 }, () => ({
      width: 488,
      height: 512,
    }));
    const wrapped = computeAdaptiveGroupLayout({
      items: sixGroups,
      containerWidth: 1480,
      containerHeight: 583,
    });
    expect(wrapped.rows).toEqual([
      [0, 1, 2],
      [3, 4, 5],
    ]);
    expect(wrapped.scale).toBeGreaterThan(0.51);
    expect(wrapped.scaledWidth).toBeLessThanOrEqual(1480);
    expect(wrapped.scaledHeight).toBeLessThanOrEqual(583);
  });
});

describe('computeBalancedPeoplePerRow', () => {
  it('keeps standard and medium groups on a single portrait row whenever possible', () => {
    expect(computeBalancedPeoplePerRow(3, 3)).toBe(3);
    expect(computeBalancedPeoplePerRow(5, 3)).toBe(5);
    expect(computeBalancedPeoplePerRow(6, 3)).toBe(6);
    expect(computeBalancedPeoplePerRow(7, 2)).toBe(7);
    expect(computeBalancedPeoplePerRow(8, 1)).toBe(8);
  });

  it('wraps unusually large groups into symmetric rows without orphans', () => {
    expect(computeBalancedPeoplePerRow(7, 3)).toBe(4); // 4 + 3
    expect(computeBalancedPeoplePerRow(8, 3)).toBe(4); // 4 + 4
    expect(computeBalancedPeoplePerRow(8, 2)).toBe(4); // 4 + 4
    expect(computeBalancedPeoplePerRow(9, 1)).toBe(5); // 5 + 4
  });
});
