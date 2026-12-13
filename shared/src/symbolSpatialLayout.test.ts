import { describe, expect, it } from 'vitest';
import type { SymbolItem } from './schemas.js';
import {
  computeExpandedCloudLayout,
  computeGlobalSearchCloudLayout,
  computeOverviewConstellationLayout,
  evaluateFocalLens,
  type SpatialCardNode,
} from './symbolSpatialLayout.js';

function makeSym(
  id: string,
  label: string,
  category: string,
  subcategory: string | null = null
): SymbolItem {
  return {
    id,
    libraryId: 'lib-builtin',
    label,
    imageUrl: `/media/builtin/${id}.svg`,
    category,
    subcategory,
    conceptKey: null,
    validForDate: null,
    tags: [],
    synonyms: [],
    translations: {},
    customProps: {},
  };
}

function many(category: string, n: number, sub: string | null = null): SymbolItem[] {
  return Array.from({ length: n }, (_, i) =>
    makeSym(`${category}-${sub ?? 'd'}-${i}`, `Sym ${category} ${sub ?? ''} ${String(i).padStart(2, '0')}`, category, sub)
  );
}

function assertNoOverlap(nodes: SpatialCardNode[], gap = 0): void {
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
      const min = (nodes[i].baseSizePx + nodes[j].baseSizePx) / 2 + gap;
      expect(d).toBeGreaterThanOrEqual(min - 1.5);
    }
  }
}

describe('symbolSpatialLayout', () => {
  const overviewSymbols = [
    ...many('activities', 12),
    ...many('places', 12),
    ...many('vehicles', 12),
    ...many('therapy', 12),
    ...many('school', 12),
  ];

  it('overview: 5 constellations, tiers/sizes, ellipse exclusion, determinism, pillSide', () => {
    const params = { symbols: overviewSymbols, usageStats: [] };
    const layout = computeOverviewConstellationLayout(params);
    expect(layout.territories).toHaveLength(5);
    expect(layout.nodes).toHaveLength(5 * 9);

    const act = layout.nodes.filter((n) => n.clusterCategory === 'activities');
    expect(act[0].baseSizePx).toBe(108);
    expect(act[0].depthTier).toBe('hero');
    expect(act.slice(1, 4).every((n) => n.depthTier === 'foreground')).toBe(true);
    expect(act.slice(4).every((n) => n.depthTier === 'receded')).toBe(true);
    expect(act[4].baseSizePx).toBe(62);

    for (const n of layout.nodes) {
      const r = n.baseSizePx / 2;
      const e = (n.x / (220 + r)) ** 2 + (n.y / (72 + r)) ** 2;
      expect(e).toBeGreaterThanOrEqual(0.98);
      expect(n.pillSide).toBe(n.x < 0 ? 'left' : 'right');
    }
    assertNoOverlap(layout.nodes);
    expect(computeOverviewConstellationLayout(params)).toEqual(layout);

    for (const t of layout.territories) {
      expect(t.borderRadiusCss).toContain('/');
      const dBlob = Math.hypot(t.x, t.y);
      expect(Math.hypot(t.pillX, t.pillY)).toBeLessThan(dBlob);
    }
  });

  it('overview: 6th zone when appointments included; dock gets leftovers', () => {
    const layout = computeOverviewConstellationLayout({
      symbols: [...overviewSymbols, ...many('appointments', 6), ...many('food', 3)],
      usageStats: [],
      includeAppointmentsZone: true,
    });
    expect(layout.territories).toHaveLength(6);
    expect(layout.dockCategories.map((d) => d.category)).toContain('food');
  });

  it('expanded: phyllotaxis cloud with graded sizes and pan bounds', () => {
    const layout = computeExpandedCloudLayout({
      symbols: many('food', 25),
      category: 'food',
      usageStats: [],
    });
    expect(layout.nodes).toHaveLength(25);
    expect(layout.territories).toHaveLength(0);
    expect(layout.nodes[0].depthTier).toBe('hero');
    expect(layout.nodes[0].baseSizePx).toBe(132);
    expect(layout.nodes[0].x).toBe(0);
    expect(layout.nodes[24].baseSizePx).toBe(68);
    expect(layout.nodes[24].depthTier).toBe('receded');
    expect(layout.nodes[5].depthTier).toBe('foreground');
    assertNoOverlap(layout.nodes, 26);
    for (const n of layout.nodes) {
      expect(-n.x).toBeGreaterThanOrEqual(layout.panBounds.minX);
      expect(-n.x).toBeLessThanOrEqual(layout.panBounds.maxX);
      expect(-n.y).toBeGreaterThanOrEqual(layout.panBounds.minY);
      expect(-n.y).toBeLessThanOrEqual(layout.panBounds.maxY);
    }
  });

  it('expanded: subcategory satellites and level-2 cloud', () => {
    const symbols = [...many('food', 5), ...many('food', 6, 'Obst'), ...many('food', 3, 'Getränke')];
    const layout = computeExpandedCloudLayout({ symbols, category: 'food', usageStats: [] });
    expect(layout.nodes).toHaveLength(14);
    expect(layout.territories).toHaveLength(2);
    expect(layout.territories.every((t) => t.isSubcategory && t.subcategory)).toBe(true);
    const obst = layout.nodes.filter((n) => n.clusterSubcategory === 'Obst');
    expect(obst).toHaveLength(6);
    expect(obst[0].depthTier).toBe('foreground');
    expect(obst[5].depthTier).toBe('receded');
    expect(obst[0].baseSizePx).toBe(102);
    assertNoOverlap(layout.nodes, 26);

    const l2 = computeExpandedCloudLayout({ symbols, category: 'food', subcategory: 'Obst', usageStats: [] });
    expect(l2.nodes).toHaveLength(6);
    expect(l2.territories).toHaveLength(0);
  });

  it('global search cloud ranks matches and sizes 132 -> 66', () => {
    const symbols = [...many('activities', 4), makeSym('x', 'Apfel', 'food'), makeSym('y', 'Apfelsaft', 'food')];
    const layout = computeGlobalSearchCloudLayout({ symbols, usageStats: [], query: 'apfel' });
    expect(layout.nodes.map((n) => n.symbol.id)).toEqual(['x', 'y']);
    expect(layout.nodes[0].baseSizePx).toBe(132);
    expect(layout.nodes[1].baseSizePx).toBe(66);
    expect(computeGlobalSearchCloudLayout({ symbols, usageStats: [], query: 'zzz' }).nodes).toEqual([]);
  });

  it('focal lens: overview labels and expanded magnification', () => {
    const symbols = many('food', 30);
    const layout = computeExpandedCloudLayout({ symbols, category: 'food', usageStats: [] });
    const far = layout.nodes[29];
    const hero = layout.nodes[0];

    const ovHero = evaluateFocalLens({ node: hero, panX: 0, panY: 0, isOverview: true });
    expect(ovHero.showCapsuleLabel).toBe(true);
    const recededNode: SpatialCardNode = { ...far, depthTier: 'receded' };
    expect(evaluateFocalLens({ node: recededNode, panX: 0, panY: 0, isOverview: true }).showCapsuleLabel).toBe(false);
    expect(
      evaluateFocalLens({ node: recededNode, panX: 0, panY: 0, isOverview: true, isHovered: true }).showCapsuleLabel
    ).toBe(true);

    const away = evaluateFocalLens({ node: far, panX: 0, panY: 0, isOverview: false });
    const focused = evaluateFocalLens({ node: far, panX: -far.x, panY: -far.y, isOverview: false });
    expect(away.showCapsuleLabel).toBe(false);
    expect(focused.showCapsuleLabel).toBe(true);
    expect(focused.effectiveScale * far.baseSizePx).toBeCloseTo(114, 0);
    expect(focused.effectiveScale).toBeGreaterThan(away.effectiveScale);
    expect(focused.effectiveOpacity).toBeGreaterThan(away.effectiveOpacity);
    expect(focused.zIndex).toBeGreaterThan(away.zIndex);
  });
});
