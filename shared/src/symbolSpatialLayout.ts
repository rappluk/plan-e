import type { SymbolItem, SymbolUsageStat } from './schemas.js';
import {
  buildExpandedCategoryModel,
  buildPickerNeighborhoodModel,
  searchAllSymbolsGlobal,
} from './symbolRanking.js';

export const MAX_FOCAL_SWELL = 1.12;
export const MIN_PICKER_ZOOM = 0.65;
export const MAX_PICKER_ZOOM = 1.45;

export interface SpatialPoint {
  x: number;
  y: number;
}

export interface SpatialRectObstacle {
  x: number;
  y: number;
  halfW: number;
  halfH: number;
}

export interface SpatialCardNode {
  symbol: SymbolItem;
  x: number;
  y: number;
  baseSizePx: number;
  depthTier: 'hero' | 'foreground' | 'receded';
  pillSide: 'left' | 'right';
  clusterCategory: string;
  clusterSubcategory: string | null;
  rankInCluster: number;
}

export interface SpatialTerritoryRegion {
  id: string;
  category: string;
  subcategory: string | null;
  isSubcategory: boolean;
  totalCount: number;
  seedX: number;
  seedY: number;
  polygon: SpatialPoint[];
  svgPath: string;
  pillX: number;
  pillY: number;
  pillWidthPx: number;
  pillHeightPx: number;
  isOuterRing: boolean;
  shadeIndex: number;
}

/** @deprecated Alias kept for backward compatibility. */
export type SpatialTerritoryBlob = SpatialTerritoryRegion;

export interface SpatialPanBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface SpatialCloudLayout {
  nodes: SpatialCardNode[];
  territories: SpatialTerritoryRegion[];
  dockCategories: Array<{ category: string; totalCount: number }>;
  panBounds: SpatialPanBounds;
  searchObstacle: SpatialRectObstacle | null;
}

export interface FocalLensResult {
  effectiveScale: number;
  effectiveOpacity: number;
  showCapsuleLabel: boolean;
  zIndex: number;
}

export interface DockedSearchPosition {
  x: number;
  y: number;
  dockState: 'center' | 'top' | 'bottom';
}

export interface ScreenPillPlacement {
  id: string;
  region: SpatialTerritoryRegion;
  x: number;
  y: number;
  isEdgeDocked: boolean;
  angleRad: number;
}

const GOLDEN_ANGLE = 2.399963229728653;
const WORLD_HALF = 2600;
const CARD_MIN_GAP = 10;
const PAN_PADDING = 90;

export const SEARCH_BAR_OBSTACLE: SpatialRectObstacle = {
  x: 0,
  y: 0,
  halfW: 204,
  halfH: 32,
};

function clamp(v: number, min: number, max: number): number {
  if (min > max) return (min + max) / 2;
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function gradedSize(i: number, n: number, max: number, min: number): number {
  if (n <= 1) return max;
  return Math.round(lerp(max, min, i / (n - 1)));
}

function estimatePillWidth(labelLength: number): number {
  return clamp(Math.round(68 + labelLength * 7.8), 116, 188);
}

// ---------------------------------------------------------------------------
// Seamless Half-Plane Voronoi Tessellation (Sutherland-Hodgman)
// ---------------------------------------------------------------------------

function clipPolygonByHalfPlane(
  polygon: SpatialPoint[],
  px: number,
  py: number,
  nx: number,
  ny: number
): SpatialPoint[] {
  if (polygon.length === 0) return [];
  const out: SpatialPoint[] = [];
  const evalFn = (pt: SpatialPoint) => (pt.x - px) * nx + (pt.y - py) * ny;

  let prev = polygon[polygon.length - 1];
  let prevVal = evalFn(prev);
  let prevInside = prevVal <= 1e-6;

  for (let i = 0; i < polygon.length; i++) {
    const curr = polygon[i];
    const currVal = evalFn(curr);
    const currInside = currVal <= 1e-6;

    if (currInside !== prevInside) {
      const denom = prevVal - currVal;
      const t = Math.abs(denom) < 1e-9 ? 0.5 : prevVal / denom;
      out.push({
        x: prev.x + (curr.x - prev.x) * t,
        y: prev.y + (curr.y - prev.y) * t,
      });
    }
    if (currInside) {
      out.push(curr);
    }

    prev = curr;
    prevVal = currVal;
    prevInside = currInside;
  }

  return out;
}

function computeVoronoiPolygons(seeds: SpatialPoint[]): SpatialPoint[][] {
  const worldSquare: SpatialPoint[] = [
    { x: -WORLD_HALF, y: -WORLD_HALF },
    { x: WORLD_HALF, y: -WORLD_HALF },
    { x: WORLD_HALF, y: WORLD_HALF },
    { x: -WORLD_HALF, y: WORLD_HALF },
  ];

  if (seeds.length === 0) return [];
  if (seeds.length === 1) return [worldSquare];

  return seeds.map((si, i) => {
    let poly = worldSquare;
    for (let j = 0; j < seeds.length; j++) {
      if (i === j) continue;
      const sj = seeds[j];
      const mx = (si.x + sj.x) / 2;
      const my = (si.y + sj.y) / 2;
      const nx = sj.x - si.x;
      const ny = sj.y - si.y;
      poly = clipPolygonByHalfPlane(poly, mx, my, nx, ny);
      if (poly.length === 0) break;
    }
    return poly.map((p) => ({
      x: Math.round(p.x * 10) / 10,
      y: Math.round(p.y * 10) / 10,
    }));
  });
}

function polygonToSvgPath(polygon: SpatialPoint[]): string {
  if (polygon.length < 3) return '';
  return (
    polygon
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ') + ' Z'
  );
}

// ---------------------------------------------------------------------------
// Strict Zero-Overlap AABB Collision Relaxation (at Peak 1.12x Swell)
// ---------------------------------------------------------------------------

interface RectBody {
  x: number;
  y: number;
  halfW: number;
  halfH: number;
  fixed: boolean;
  territoryIndex?: number;
  homeX?: number;
  homeY?: number;
}

function resolvePairwiseAabb(a: RectBody, b: RectBody, gap: number): boolean {
  if (a.fixed && b.fixed) return false;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const reqX = a.halfW + b.halfW + gap;
  const reqY = a.halfH + b.halfH + gap;
  const overlapX = reqX - Math.abs(dx);
  const overlapY = reqY - Math.abs(dy);

  if (overlapX <= 0 || overlapY <= 0) return false;

  if (overlapX < overlapY) {
    const sign = dx === 0 ? (a.x <= 0 ? -1 : 1) : Math.sign(dx);
    if (a.fixed) {
      b.x += sign * overlapX;
    } else if (b.fixed) {
      a.x -= sign * overlapX;
    } else {
      a.x -= sign * (overlapX / 2);
      b.x += sign * (overlapX / 2);
    }
  } else {
    const sign = dy === 0 ? (a.y <= 0 ? -1 : 1) : Math.sign(dy);
    if (a.fixed) {
      b.y += sign * overlapY;
    } else if (b.fixed) {
      a.y -= sign * overlapY;
    } else {
      a.y -= sign * (overlapY / 2);
      b.y += sign * (overlapY / 2);
    }
  }
  return true;
}

function pushInsideVoronoiCell(
  body: RectBody,
  seedIndex: number,
  seeds: SpatialPoint[],
  margin: number
): void {
  const si = seeds[seedIndex];
  if (!si) return;
  for (let j = 0; j < seeds.length; j++) {
    if (j === seedIndex) continue;
    const sj = seeds[j];
    const nx = sj.x - si.x;
    const ny = sj.y - si.y;
    const len = Math.hypot(nx, ny);
    if (len < 1e-6) continue;
    const ux = nx / len;
    const uy = ny / len;
    const mx = (si.x + sj.x) / 2;
    const my = (si.y + sj.y) / 2;
    const signedDist = (body.x - mx) * ux + (body.y - my) * uy;
    const limit = -(body.halfW * 0.55 + margin);
    if (signedDist > limit) {
      const pull = (signedDist - limit) * 0.45;
      body.x -= ux * pull;
      body.y -= uy * pull;
    }
  }
}

function relaxRectBodies(
  cards: RectBody[],
  obstacles: RectBody[],
  seeds?: SpatialPoint[]
): void {
  const all = [...obstacles, ...cards];

  // Phase 1: Soft territory cohesion + AABB collision avoidance
  for (let iter = 0; iter < 90; iter++) {
    let moved = false;

    if (seeds && seeds.length > 1 && iter < 45) {
      for (const c of cards) {
        if (c.territoryIndex !== undefined && c.territoryIndex >= 0) {
          pushInsideVoronoiCell(c, c.territoryIndex, seeds, 6);
        }
      }
    }

    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        if (resolvePairwiseAabb(all[i], all[j], CARD_MIN_GAP)) {
          moved = true;
        }
      }
    }

    if (!moved && iter >= 45) break;
  }

  // Phase 2: Pure strict zero-overlap guarantee pass (no external pulls)
  for (let iter = 0; iter < 80; iter++) {
    let moved = false;
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        if (resolvePairwiseAabb(all[i], all[j], CARD_MIN_GAP)) {
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
}

function computePanBounds(
  nodes: SpatialCardNode[],
  territories: SpatialTerritoryRegion[]
): SpatialPanBounds {
  let minNX = 0;
  let maxNX = 0;
  let minNY = 0;
  let maxNY = 0;
  for (const n of nodes) {
    const r = (n.baseSizePx * MAX_FOCAL_SWELL) / 2;
    minNX = Math.min(minNX, n.x - r);
    maxNX = Math.max(maxNX, n.x + r);
    minNY = Math.min(minNY, n.y - r);
    maxNY = Math.max(maxNY, n.y + r);
  }
  for (const t of territories) {
    minNX = Math.min(minNX, t.pillX - t.pillWidthPx / 2);
    maxNX = Math.max(maxNX, t.pillX + t.pillWidthPx / 2);
    minNY = Math.min(minNY, t.pillY - t.pillHeightPx / 2);
    maxNY = Math.max(maxNY, t.pillY + t.pillHeightPx / 2);
  }
  return {
    minX: Math.round(-maxNX - PAN_PADDING),
    maxX: Math.round(-minNX + PAN_PADDING),
    minY: Math.round(-maxNY - PAN_PADDING),
    maxY: Math.round(-minNY + PAN_PADDING),
  };
}

function phyllotaxisPoint(i: number, spacing: number): SpatialPoint {
  if (i === 0) return { x: 0, y: 0 };
  const a = i * GOLDEN_ANGLE;
  const r = spacing * Math.sqrt(i);
  return { x: Math.cos(a) * r, y: Math.sin(a) * r };
}

interface CardSeed {
  symbol: SymbolItem;
  x: number;
  y: number;
  size: number;
  tier: SpatialCardNode['depthTier'];
  category: string;
  subcategory: string | null;
  rank: number;
  territoryIndex: number;
}

function finalizeCardNodes(
  cardSeeds: CardSeed[],
  obstacles: SpatialRectObstacle[],
  territorySeeds?: SpatialPoint[]
): SpatialCardNode[] {
  const fixedObstacles: RectBody[] = obstacles.map((o) => ({
    x: o.x,
    y: o.y,
    halfW: o.halfW,
    halfH: o.halfH,
    fixed: true,
  }));
  const cardBodies: RectBody[] = cardSeeds.map((s) => {
    const maxHalf = (s.size * MAX_FOCAL_SWELL) / 2;
    return {
      x: s.x,
      y: s.y,
      halfW: maxHalf,
      halfH: maxHalf,
      fixed: false,
      territoryIndex: s.territoryIndex,
      homeX: s.x,
      homeY: s.y,
    };
  });

  relaxRectBodies(cardBodies, fixedObstacles, territorySeeds);

  return cardSeeds.map((s, idx) => {
    const b = cardBodies[idx];
    return {
      symbol: s.symbol,
      x: Math.round(b.x * 10) / 10,
      y: Math.round(b.y * 10) / 10,
      baseSizePx: s.size,
      depthTier: s.tier,
      pillSide: b.x < 0 ? 'left' : 'right',
      clusterCategory: s.category,
      clusterSubcategory: s.subcategory,
      rankInCluster: s.rank,
    };
  });
}

// ---------------------------------------------------------------------------
// Overview (Level 0) — Seamless Voronoi Map for ALL Categories
// ---------------------------------------------------------------------------

export interface OverviewConstellationParams {
  symbols: SymbolItem[];
  usageStats: SymbolUsageStat[];
  templateId?: string;
  slotId?: string;
  includeAppointmentsZone?: boolean;
  stageWidth?: number;
  stageHeight?: number;
}

const CORE_CARD_SIZES = [104, 96, 92, 88, 86, 84];
const OUTER_CARD_SIZES = [96, 92, 88, 86, 84, 82];

export function computeOverviewConstellationLayout(
  params: OverviewConstellationParams
): SpatialCloudLayout {
  const model = buildPickerNeighborhoodModel({
    symbols: params.symbols,
    usageStats: params.usageStats,
    templateId: params.templateId,
    slotId: params.slotId,
    includeAppointmentsZone: params.includeAppointmentsZone,
    coreCount: 6,
    peekCount: 0,
  });

  const coreZones = model.zones;
  const hasSixCore = coreZones.length >= 6;

  // Dock enlarge pills tightly along top & bottom perimeter of the central Search pill
  const coreSpecs = hasSixCore
    ? [
        { seedX: -290, seedY: -200, pillX: -175, pillY: -66 },
        { seedX: 0, seedY: -235, pillX: 0, pillY: -66 },
        { seedX: 290, seedY: -200, pillX: 175, pillY: -66 },
        { seedX: -290, seedY: 205, pillX: -175, pillY: 66 },
        { seedX: 0, seedY: 240, pillX: 0, pillY: 66 },
        { seedX: 290, seedY: 205, pillX: 175, pillY: 66 },
      ]
    : [
        { seedX: -290, seedY: -195, pillX: -175, pillY: -66 },
        { seedX: 0, seedY: -230, pillX: 0, pillY: -66 },
        { seedX: 290, seedY: -195, pillX: 175, pillY: -66 },
        { seedX: -240, seedY: 205, pillX: -112, pillY: 66 },
        { seedX: 240, seedY: 205, pillX: 112, pillY: 66 },
      ];

  interface ZonePlan {
    category: string;
    cards: SymbolItem[];
    totalCount: number;
    seedX: number;
    seedY: number;
    pillX: number;
    pillY: number;
    isOuterRing: boolean;
  }

  const plans: ZonePlan[] = coreZones.slice(0, coreSpecs.length).map((zone, idx) => ({
    category: zone.category,
    cards: zone.coreCards,
    totalCount: zone.totalCount,
    seedX: coreSpecs[idx].seedX,
    seedY: coreSpecs[idx].seedY,
    pillX: coreSpecs[idx].pillX,
    pillY: coreSpecs[idx].pillY,
    isOuterRing: false,
  }));

  // Outer-ring seamless Voronoi territories for ALL remaining non-empty categories
  const outerCategories = model.dockCategories;
  if (outerCategories.length > 0) {
    const outerRx = 720;
    const outerRy = 530;
    outerCategories.forEach((dock, idx) => {
      const catExpanded = buildExpandedCategoryModel({
        symbols: params.symbols,
        category: dock.category,
        usageStats: params.usageStats,
        templateId: params.templateId,
        slotId: params.slotId,
      });
      const angle = -Math.PI / 6 + (idx * 2 * Math.PI) / outerCategories.length;
      const seedX = Math.round(Math.cos(angle) * outerRx);
      const seedY = Math.round(Math.sin(angle) * outerRy);
      plans.push({
        category: dock.category,
        cards: catExpanded.allCards.slice(0, 6),
        totalCount: dock.totalCount,
        seedX,
        seedY,
        pillX: Math.round(seedX * 0.72),
        pillY: Math.round(seedY * 0.72),
        isOuterRing: true,
      });
    });
  }

  const territorySeeds = plans.map((p) => ({ x: p.seedX, y: p.seedY }));
  const polygons = computeVoronoiPolygons(territorySeeds);

  const territories: SpatialTerritoryRegion[] = plans.map((plan, idx) => {
    const pillWidthPx = estimatePillWidth(plan.category.length + 4);
    return {
      id: `zone:${plan.category}`,
      category: plan.category,
      subcategory: null,
      isSubcategory: false,
      totalCount: plan.totalCount,
      seedX: plan.seedX,
      seedY: plan.seedY,
      polygon: polygons[idx] ?? [],
      svgPath: polygonToSvgPath(polygons[idx] ?? []),
      pillX: plan.pillX,
      pillY: plan.pillY,
      pillWidthPx,
      pillHeightPx: 44,
      isOuterRing: plan.isOuterRing,
      shadeIndex: idx,
    };
  });

  const cardSeeds: CardSeed[] = [];
  plans.forEach((plan, ti) => {
    const sizes = plan.isOuterRing ? OUTER_CARD_SIZES : CORE_CARD_SIZES;
    const outAngle = Math.atan2(plan.seedY, plan.seedX);
    const tangentAngle = outAngle + Math.PI / 2;

    plan.cards.forEach((sym, ci) => {
      const row = Math.floor(ci / 3);
      const col = (ci % 3) - 1;
      const radialOffset = (row - 0.35) * 116;
      const lateralOffset = col * 114;
      const x =
        plan.seedX +
        Math.cos(outAngle) * radialOffset +
        Math.cos(tangentAngle) * lateralOffset;
      const y =
        plan.seedY +
        Math.sin(outAngle) * radialOffset +
        Math.sin(tangentAngle) * lateralOffset;

      cardSeeds.push({
        symbol: sym,
        x,
        y,
        size: sizes[Math.min(ci, sizes.length - 1)],
        tier: ci === 0 ? 'hero' : 'foreground',
        category: plan.category,
        subcategory: null,
        rank: ci,
        territoryIndex: ti,
      });
    });
  });

  const obstacles: SpatialRectObstacle[] = [
    SEARCH_BAR_OBSTACLE,
    ...territories.map((t) => ({
      x: t.pillX,
      y: t.pillY,
      halfW: t.pillWidthPx / 2 + 4,
      halfH: t.pillHeightPx / 2 + 4,
    })),
  ];

  const nodes = finalizeCardNodes(cardSeeds, obstacles, territorySeeds);

  return {
    nodes,
    territories,
    dockCategories: model.dockCategories.map((d) => ({ ...d })),
    panBounds: computePanBounds(nodes, territories),
    searchObstacle: SEARCH_BAR_OBSTACLE,
  };
}

// ---------------------------------------------------------------------------
// Expanded Category (Level 1) & Subcategory (Level 2)
// ---------------------------------------------------------------------------

export interface ExpandedCloudParams {
  symbols: SymbolItem[];
  category: string;
  subcategory?: string | null;
  usageStats: SymbolUsageStat[];
  templateId?: string;
  slotId?: string;
  stageWidth?: number;
  stageHeight?: number;
}

export function computeExpandedCloudLayout(params: ExpandedCloudParams): SpatialCloudLayout {
  const model = buildExpandedCategoryModel({
    symbols: params.symbols,
    category: params.category,
    usageStats: params.usageStats,
    templateId: params.templateId,
    slotId: params.slotId,
  });
  const subcategory = params.subcategory?.trim() || null;

  // Level 2 (leaf subcategory) OR Level 1 category with no subcategories:
  // Tight radial cloud packed cleanly around the centered Search bar.
  if (subcategory || model.subcategories.length === 0) {
    const cards = subcategory
      ? model.subcategories.find((s) => s.name === subcategory)?.allCards ?? []
      : model.allCards;

    const cardSeeds: CardSeed[] = cards.map((sym, i) => {
      const p = phyllotaxisPoint(i + 1, 92);
      return {
        symbol: sym,
        x: p.x,
        y: p.y + (p.y >= 0 ? 48 : -48),
        size: gradedSize(i, cards.length, 114, 84),
        tier: i === 0 ? 'hero' : 'foreground',
        category: params.category,
        subcategory,
        rank: i,
        territoryIndex: -1,
      };
    });

    const nodes = finalizeCardNodes(cardSeeds, [SEARCH_BAR_OBSTACLE]);
    return {
      nodes,
      territories: [],
      dockCategories: [],
      panBounds: computePanBounds(nodes, []),
      searchObstacle: SEARCH_BAR_OBSTACLE,
    };
  }

  // Level 1 with subcategories: Unified Seamless Voronoi Territory Tessellation!
  interface SubZonePlan {
    id: string;
    subcategory: string | null;
    cards: SymbolItem[];
    totalCount: number;
    seedX: number;
    seedY: number;
    pillX: number;
    pillY: number;
    hasPill: boolean;
  }

  const rawGroups: Array<{ subcategory: string | null; cards: SymbolItem[] }> = [
    ...model.subcategories.map((s) => ({ subcategory: s.name, cards: s.allCards })),
    ...(model.directCards.length > 0
      ? [{ subcategory: null, cards: model.directCards }]
      : []),
  ];

  const count = rawGroups.length;
  const subPlans: SubZonePlan[] = rawGroups.map((g, idx) => {
    const topHalf = idx < Math.ceil(count / 2);
    const rowIdx = topHalf ? idx : idx - Math.ceil(count / 2);
    const rowCount = topHalf ? Math.ceil(count / 2) : Math.floor(count / 2);
    const colOffset = rowCount <= 1 ? 0 : rowIdx - (rowCount - 1) / 2;

    const pillY = topHalf ? -66 : 66;
    const pillX = Math.round(colOffset * 185);
    const seedX = Math.round(colOffset * 320);
    const seedY = topHalf ? -220 : 225;

    return {
      id: g.subcategory ? `sub:${params.category}:${g.subcategory}` : `direct:${params.category}`,
      subcategory: g.subcategory,
      cards: g.cards,
      totalCount: g.cards.length,
      seedX,
      seedY,
      pillX,
      pillY,
      hasPill: g.subcategory !== null,
    };
  });

  const territorySeeds = subPlans.map((p) => ({ x: p.seedX, y: p.seedY }));
  const polygons = computeVoronoiPolygons(territorySeeds);

  const territories: SpatialTerritoryRegion[] = subPlans.map((plan, idx) => ({
    id: plan.id,
    category: params.category,
    subcategory: plan.subcategory,
    isSubcategory: plan.hasPill,
    totalCount: plan.totalCount,
    seedX: plan.seedX,
    seedY: plan.seedY,
    polygon: polygons[idx] ?? [],
    svgPath: polygonToSvgPath(polygons[idx] ?? []),
    pillX: plan.pillX,
    pillY: plan.pillY,
    pillWidthPx: plan.subcategory ? estimatePillWidth(plan.subcategory.length + 3) : 0,
    pillHeightPx: plan.hasPill ? 44 : 0,
    isOuterRing: false,
    shadeIndex: idx,
  }));

  const cardSeeds: CardSeed[] = [];
  subPlans.forEach((plan, ti) => {
    const outAngle = Math.atan2(plan.seedY, plan.seedX);
    const tangentAngle = outAngle + Math.PI / 2;
    plan.cards.forEach((sym, ci) => {
      const row = Math.floor(ci / 3);
      const col = (ci % 3) - 1;
      const radialOffset = (row - 0.3) * 118;
      const lateralOffset = col * 118;
      cardSeeds.push({
        symbol: sym,
        x:
          plan.seedX +
          Math.cos(outAngle) * radialOffset +
          Math.cos(tangentAngle) * lateralOffset,
        y:
          plan.seedY +
          Math.sin(outAngle) * radialOffset +
          Math.sin(tangentAngle) * lateralOffset,
        size: gradedSize(ci, plan.cards.length, 108, 84),
        tier: ci === 0 ? 'hero' : 'foreground',
        category: params.category,
        subcategory: plan.subcategory,
        rank: ci,
        territoryIndex: ti,
      });
    });
  });

  const obstacles: SpatialRectObstacle[] = [
    SEARCH_BAR_OBSTACLE,
    ...territories
      .filter((t) => t.isSubcategory)
      .map((t) => ({
        x: t.pillX,
        y: t.pillY,
        halfW: t.pillWidthPx / 2 + 4,
        halfH: t.pillHeightPx / 2 + 4,
      })),
  ];

  const nodes = finalizeCardNodes(cardSeeds, obstacles, territorySeeds);

  return {
    nodes,
    territories,
    dockCategories: [],
    panBounds: computePanBounds(nodes, territories),
    searchObstacle: SEARCH_BAR_OBSTACLE,
  };
}

// ---------------------------------------------------------------------------
// Global Search Cloud
// ---------------------------------------------------------------------------

export interface GlobalSearchCloudParams {
  symbols: SymbolItem[];
  usageStats: SymbolUsageStat[];
  templateId?: string;
  slotId?: string;
  query: string;
  categoryLabels?: Record<string, string>;
  stageWidth?: number;
  stageHeight?: number;
}

export function computeGlobalSearchCloudLayout(
  params: GlobalSearchCloudParams
): SpatialCloudLayout {
  const results = searchAllSymbolsGlobal({
    symbols: params.symbols,
    usageStats: params.usageStats,
    templateId: params.templateId,
    slotId: params.slotId,
    query: params.query,
    categoryLabels: params.categoryLabels,
  });

  const cardSeeds: CardSeed[] = results.map((sym, i) => {
    const p = phyllotaxisPoint(i, 96);
    return {
      symbol: sym,
      x: p.x,
      y: p.y,
      size: gradedSize(i, results.length, 114, 84),
      tier: i === 0 ? 'hero' : 'foreground',
      category: sym.category,
      subcategory: sym.subcategory?.trim() || null,
      rank: i,
      territoryIndex: -1,
    };
  });

  const nodes = finalizeCardNodes(cardSeeds, []);
  return {
    nodes,
    territories: [],
    dockCategories: [],
    panBounds: computePanBounds(nodes, []),
    searchObstacle: null,
  };
}

// ---------------------------------------------------------------------------
// Bounded Focal Lens (Max 1.12x Swell, Always Readable & 1-Tap Clickable)
// ---------------------------------------------------------------------------

export interface FocalLensParams {
  node: SpatialCardNode;
  panX: number;
  panY: number;
  zoom?: number;
  isOverview: boolean;
  isHovered?: boolean;
  viewportRadius?: number;
}

export function evaluateFocalLens(params: FocalLensParams): FocalLensResult {
  const { node, panX, panY, zoom = 1, isHovered = false } = params;
  const radius = params.viewportRadius ?? 300;
  const screenX = node.x * zoom + panX;
  const screenY = node.y * zoom + panY;
  const dist = Math.hypot(screenX, screenY);

  const prox = 1 - smoothstep(0, radius * 1.35, dist);
  const swell = 1 + (MAX_FOCAL_SWELL - 1) * prox;
  const effectiveScale = Math.min(MAX_FOCAL_SWELL, isHovered ? swell + 0.03 : swell);

  return {
    effectiveScale: Math.round(effectiveScale * 1000) / 1000,
    effectiveOpacity: 1,
    showCapsuleLabel: true,
    zIndex: 10 + Math.round(prox * 18) + (isHovered ? 10 : 0),
  };
}

// ---------------------------------------------------------------------------
// Virtual-Keyboard-Safe Search Bar Docking
// ---------------------------------------------------------------------------

export function computeDockedSearchPosition(params: {
  panX: number;
  panY: number;
  stageWidth: number;
  stageHeight: number;
  isFocusedOrSearching: boolean;
}): DockedSearchPosition {
  const { panX, panY, stageWidth, stageHeight, isFocusedOrSearching } = params;
  const w = stageWidth > 0 ? stageWidth : 960;
  const h = stageHeight > 0 ? stageHeight : 640;

  const topY = -h / 2 + 38;
  const bottomY = h / 2 - 38;
  const maxX = Math.max(0, w / 2 - 235);

  if (isFocusedOrSearching) {
    return { x: 0, y: Math.round(topY), dockState: 'top' };
  }

  const clampedX = Math.round(clamp(panX, -maxX, maxX));
  if (panY <= topY) {
    return { x: clampedX, y: Math.round(topY), dockState: 'top' };
  }
  if (panY >= bottomY) {
    return { x: clampedX, y: Math.round(bottomY), dockState: 'bottom' };
  }
  return { x: clampedX, y: Math.round(panY), dockState: 'center' };
}

// ---------------------------------------------------------------------------
// Screen-Space Edge-Hovered Category / Subcategory Pills
// ---------------------------------------------------------------------------

export function computeEdgeClampedPillPositions(params: {
  territories: SpatialTerritoryRegion[];
  panX: number;
  panY: number;
  zoom: number;
  stageWidth: number;
  stageHeight: number;
  searchDockState?: 'center' | 'top' | 'bottom';
}): ScreenPillPlacement[] {
  const { territories, panX, panY, zoom, stageWidth, stageHeight, searchDockState } = params;
  const w = stageWidth > 0 ? stageWidth : 960;
  const h = stageHeight > 0 ? stageHeight : 640;

  const edgePadX = 82;
  const edgePadTop = searchDockState === 'top' ? 84 : 58;
  const edgePadBottom = searchDockState === 'bottom' ? 84 : 42;

  const minX = -w / 2 + edgePadX;
  const maxX = w / 2 - edgePadX;
  const minY = -h / 2 + edgePadTop;
  const maxY = h / 2 - edgePadBottom;

  const pillRegions = territories.filter((t) => !t.isSubcategory || t.subcategory !== null);

  const placements: ScreenPillPlacement[] = pillRegions.map((region) => {
    const sx = region.pillX * zoom + panX;
    const sy = region.pillY * zoom + panY;

    const inside = sx >= minX && sx <= maxX && sy >= minY && sy <= maxY;
    if (inside) {
      return {
        id: region.id,
        region,
        x: Math.round(sx * 10) / 10,
        y: Math.round(sy * 10) / 10,
        isEdgeDocked: false,
        angleRad: Math.atan2(sy, sx),
      };
    }

    // Raycast from screen center (0,0) toward (sx, sy) onto the safe perimeter box
    const angleRad = Math.atan2(sy, sx);
    const dx = sx === 0 && sy === 0 ? 1 : sx;
    const dy = sy;
    let tBest = Infinity;
    if (dx > 0) tBest = Math.min(tBest, maxX / dx);
    if (dx < 0) tBest = Math.min(tBest, minX / dx);
    if (dy > 0) tBest = Math.min(tBest, maxY / dy);
    if (dy < 0) tBest = Math.min(tBest, minY / dy);
    if (!Number.isFinite(tBest)) tBest = 1;

    return {
      id: region.id,
      region,
      x: Math.round(clamp(dx * tBest, minX, maxX) * 10) / 10,
      y: Math.round(clamp(dy * tBest, minY, maxY) * 10) / 10,
      isEdgeDocked: true,
      angleRad,
    };
  });

  // Separate edge-docked pills along the perimeter so they never stack on top of each other
  const edgeDocked = placements.filter((p) => p.isEdgeDocked);
  for (let iter = 0; iter < 16; iter++) {
    let moved = false;
    for (let i = 0; i < edgeDocked.length; i++) {
      for (let j = i + 1; j < edgeDocked.length; j++) {
        const a = edgeDocked[i];
        const b = edgeDocked[j];
        const reqX = (a.region.pillWidthPx + b.region.pillWidthPx) / 2 + 8;
        const reqY = 48;
        const ox = reqX - Math.abs(b.x - a.x);
        const oy = reqY - Math.abs(b.y - a.y);
        if (ox <= 0 || oy <= 0) continue;

        const onHorizontalEdge =
          Math.abs(a.y - minY) < 6 || Math.abs(a.y - maxY) < 6;
        if (onHorizontalEdge) {
          const sign = b.x >= a.x ? 1 : -1;
          a.x = clamp(a.x - sign * (ox / 2), minX, maxX);
          b.x = clamp(b.x + sign * (ox / 2), minX, maxX);
        } else {
          const sign = b.y >= a.y ? 1 : -1;
          a.y = clamp(a.y - sign * (oy / 2), minY, maxY);
          b.y = clamp(b.y + sign * (oy / 2), minY, maxY);
        }
        moved = true;
      }
    }
    if (!moved) break;
  }

  return placements;
}
