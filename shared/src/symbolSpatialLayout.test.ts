import { describe, expect, it } from 'vitest';
import type { SymbolItem } from './schemas.js';
import { getCategoryTheme, getSubcategoryShade } from './symbolCategories.js';
import {
  computeDockedSearchPosition,
  computeEdgeClampedPillPositions,
  computeExpandedCloudLayout,
  computeGlobalSearchCloudLayout,
  computeOverviewConstellationLayout,
  evaluateFocalLens,
  MAX_FOCAL_SWELL,
  SEARCH_BAR_OBSTACLE,
  type SpatialCardNode,
  type SpatialRectObstacle,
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
    makeSym(
      `${category}-${sub ?? 'd'}-${i}`,
      `Sym ${category} ${sub ?? ''} ${String(i).padStart(2, '0')}`,
      category,
      sub
    )
  );
}

function assertZeroAabbOverlap(
  nodes: SpatialCardNode[],
  obstacles: SpatialRectObstacle[] = []
): void {
  const rects = [
    ...nodes.map((n) => {
      const half = (n.baseSizePx * MAX_FOCAL_SWELL) / 2;
      return { id: n.symbol.id, x: n.x, y: n.y, halfW: half, halfH: half, isObstacle: false };
    }),
    ...obstacles.map((o, idx) => ({
      id: `obs-${idx}`,
      x: o.x,
      y: o.y,
      halfW: o.halfW,
      halfH: o.halfH,
      isObstacle: true,
    })),
  ];

  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      if (a.isObstacle && b.isObstacle) continue;
      const overlapX = a.halfW + b.halfW - Math.abs(b.x - a.x);
      const overlapY = a.halfH + b.halfH - Math.abs(b.y - a.y);
      const overlaps = overlapX > 1.5 && overlapY > 1.5;
      expect(overlaps, `Overlap between ${a.id} and ${b.id}: ox=${overlapX}, oy=${overlapY}`).toBe(
        false
      );
    }
  }
}

function polygonArea(poly: Array<{ x: number; y: number }>): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

describe('symbolSpatialLayout (Phase 4.5c Voronoi & Zero-Overlap)', () => {
  const allTenCategories = [
    ...many('activities', 12),
    ...many('places', 10),
    ...many('vehicles', 8),
    ...many('therapy', 8),
    ...many('school', 8),
    ...many('appointments', 6),
    ...many('food', 8),
    ...many('meals', 6),
    ...many('duties', 6),
    ...many('hygiene', 6),
  ];

  it('overview: places ALL 10 categories as seamless Voronoi territories with zero card/pill/search overlap', () => {
    const layout = computeOverviewConstellationLayout({
      symbols: allTenCategories,
      usageStats: [],
    });

    // All 10 categories live on the seamless 2D map (5 core + 5 outer ring)
    expect(layout.territories).toHaveLength(10);
    expect(layout.territories.filter((t) => !t.isOuterRing)).toHaveLength(5);
    expect(layout.territories.filter((t) => t.isOuterRing)).toHaveLength(5);

    // Every territory has a valid closed Voronoi polygon covering the 5200x5200 world seamlessly
    let totalArea = 0;
    for (const t of layout.territories) {
      expect(t.polygon.length).toBeGreaterThanOrEqual(3);
      expect(t.svgPath.startsWith('M')).toBe(true);
      expect(t.svgPath.endsWith('Z')).toBe(true);
      const area = polygonArea(t.polygon);
      expect(area).toBeGreaterThan(10000);
      totalArea += area;
    }
    expect(totalArea).toBeCloseTo(5200 * 5200, -3);

    // Core enlarge buttons are docked tightly around the central Search bar
    for (const core of layout.territories.filter((t) => !t.isOuterRing)) {
      expect(Math.abs(core.pillY)).toBeLessThanOrEqual(70);
    }

    // Strict zero-overlap at peak 1.12x swell against all cards, pills, and Search bar
    const obstacles: SpatialRectObstacle[] = [
      SEARCH_BAR_OBSTACLE,
      ...layout.territories.map((t) => ({
        x: t.pillX,
        y: t.pillY,
        halfW: t.pillWidthPx / 2,
        halfH: t.pillHeightPx / 2,
      })),
    ];
    assertZeroAabbOverlap(layout.nodes, obstacles);

    // Deterministic output
    expect(
      computeOverviewConstellationLayout({ symbols: allTenCategories, usageStats: [] })
    ).toEqual(layout);
  });

  it('expanded Level 1 with subcategories: seamless Voronoi tessellation & zero overlaps', () => {
    const symbols = [
      ...many('activities', 4),
      ...many('activities', 8, 'Draußen & Bewegung'),
      ...many('activities', 6, 'Kreativ & Musik'),
      ...many('activities', 5, 'Medien & Entspannung'),
    ];
    const layout = computeExpandedCloudLayout({
      symbols,
      category: 'activities',
      usageStats: [],
    });

    expect(layout.nodes).toHaveLength(23);
    // 3 subcategories + 1 direct-cards region seamlessly tessellating the 5200x5200 world
    expect(layout.territories).toHaveLength(4);
    const totalArea = layout.territories.reduce((acc, t) => acc + polygonArea(t.polygon), 0);
    expect(totalArea).toBeCloseTo(5200 * 5200, -3);

    const obstacles: SpatialRectObstacle[] = [
      SEARCH_BAR_OBSTACLE,
      ...layout.territories
        .filter((t) => t.isSubcategory)
        .map((t) => ({
          x: t.pillX,
          y: t.pillY,
          halfW: t.pillWidthPx / 2,
          halfH: t.pillHeightPx / 2,
        })),
    ];
    assertZeroAabbOverlap(layout.nodes, obstacles);

    // Level 2 leaf subcategory has zero overlaps too
    const l2 = computeExpandedCloudLayout({
      symbols,
      category: 'activities',
      subcategory: 'Draußen & Bewegung',
      usageStats: [],
    });
    expect(l2.nodes).toHaveLength(8);
    expect(l2.territories).toHaveLength(0);
    assertZeroAabbOverlap(l2.nodes, [SEARCH_BAR_OBSTACLE]);
  });

  it('global search cloud ranks matches with zero AABB overlap', () => {
    const symbols = [
      ...many('activities', 4),
      makeSym('x', 'Apfel', 'food'),
      makeSym('y', 'Apfelsaft', 'food'),
      makeSym('z', 'Apfelkuchen', 'food'),
    ];
    const layout = computeGlobalSearchCloudLayout({
      symbols,
      usageStats: [],
      query: 'apfel',
    });
    expect(layout.nodes.map((n) => n.symbol.id)).toEqual(['x', 'z', 'y']);
    assertZeroAabbOverlap(layout.nodes, []);
  });

  it('focal lens keeps bounded 1.0..1.12 swell, full opacity, and always-visible labels', () => {
    const layout = computeExpandedCloudLayout({
      symbols: many('food', 18),
      category: 'food',
      usageStats: [],
    });
    for (const node of layout.nodes) {
      const lens = evaluateFocalLens({ node, panX: 0, panY: 0, zoom: 1, isOverview: false });
      expect(lens.showCapsuleLabel).toBe(true);
      expect(lens.effectiveOpacity).toBe(1);
      expect(lens.effectiveScale).toBeGreaterThanOrEqual(1);
      expect(lens.effectiveScale).toBeLessThanOrEqual(MAX_FOCAL_SWELL);
    }
  });

  it('search docking clamps to top/bottom when panned off-screen and locks to top while focused', () => {
    expect(
      computeDockedSearchPosition({
        panX: 0,
        panY: 0,
        stageWidth: 1000,
        stageHeight: 700,
        isFocusedOrSearching: false,
      }).dockState
    ).toBe('center');

    expect(
      computeDockedSearchPosition({
        panX: 0,
        panY: -450,
        stageWidth: 1000,
        stageHeight: 700,
        isFocusedOrSearching: false,
      }).dockState
    ).toBe('top');

    expect(
      computeDockedSearchPosition({
        panX: 0,
        panY: 450,
        stageWidth: 1000,
        stageHeight: 700,
        isFocusedOrSearching: false,
      }).dockState
    ).toBe('bottom');

    expect(
      computeDockedSearchPosition({
        panX: 120,
        panY: 200,
        stageWidth: 1000,
        stageHeight: 700,
        isFocusedOrSearching: true,
      })
    ).toEqual({ x: 0, y: -312, dockState: 'top' });
  });

  it('edge-clamped pill helper clamps off-screen outer pills onto screen boundary', () => {
    const layout = computeOverviewConstellationLayout({
      symbols: allTenCategories,
      usageStats: [],
    });
    const placements = computeEdgeClampedPillPositions({
      territories: layout.territories,
      panX: 0,
      panY: 0,
      zoom: 1,
      stageWidth: 960,
      stageHeight: 640,
      searchDockState: 'center',
    });

    const core = placements.filter((p) => !p.region.isOuterRing);
    const outer = placements.filter((p) => p.region.isOuterRing);
    expect(core.every((p) => !p.isEdgeDocked)).toBe(true);
    expect(outer.some((p) => p.isEdgeDocked)).toBe(true);
    for (const p of placements) {
      expect(Math.abs(p.x)).toBeLessThanOrEqual(960 / 2);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(640 / 2);
    }
  });

  it('subcategory shades produce distinct valid hex colors within parent hue family', () => {
    const base = getCategoryTheme('activities').zoneBg;
    const s0 = getSubcategoryShade('activities', 0);
    const s1 = getSubcategoryShade('activities', 1);
    const s2 = getSubcategoryShade('activities', 2);
    expect(s0).toBe(base);
    expect(s1).not.toBe(s0);
    expect(s2).not.toBe(s1);
    expect(s1).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
