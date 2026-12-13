import type { SymbolItem, SymbolUsageStat } from './schemas.js';
import {
  buildExpandedCategoryModel,
  buildPickerNeighborhoodModel,
  searchAllSymbolsGlobal,
} from './symbolRanking.js';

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

export interface SpatialTerritoryBlob {
  id: string;
  category: string;
  subcategory: string | null;
  isSubcategory: boolean;
  totalCount: number;
  x: number;
  y: number;
  widthPx: number;
  heightPx: number;
  pillX: number;
  pillY: number;
  borderRadiusCss: string;
}

export interface SpatialPanBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface SpatialCloudLayout {
  nodes: SpatialCardNode[];
  territories: SpatialTerritoryBlob[];
  dockCategories: Array<{ category: string; totalCount: number }>;
  panBounds: SpatialPanBounds;
}

export interface FocalLensResult {
  effectiveScale: number;
  effectiveOpacity: number;
  showCapsuleLabel: boolean;
  zIndex: number;
}

const GOLDEN_ANGLE = 2.399963;
const SEARCH_ELLIPSE_RX = 220;
const SEARCH_ELLIPSE_RY = 72;
const DEFAULT_STAGE_WIDTH = 1200;
const DEFAULT_STAGE_HEIGHT = 800;
const PAN_PADDING = 40;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function hashString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function organicBorderRadius(seed: string): string {
  let h = hashString(seed);
  const next = (): number => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    return 38 + (h % 25); // 38..62
  };
  const a = [next(), next(), next(), next()];
  const b = [next(), next(), next(), next()];
  return `${a[0]}% ${100 - a[0]}% ${a[1]}% ${100 - a[1]}% / ${b[0]}% ${b[1]}% ${100 - b[1]}% ${100 - b[0]}%`;
}

interface Body {
  x: number;
  y: number;
  r: number;
  fixed?: boolean;
}

/** Deterministic pairwise circle repulsion (+ optional ellipse keep-out around origin). */
function relaxBodies(
  bodies: Body[],
  gap: number,
  iterations = 60,
  ellipse?: { rx: number; ry: number }
): void {
  for (let iter = 0; iter < iterations; iter++) {
    let moved = false;
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i];
        const b = bodies[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        const minD = a.r + b.r + gap;
        if (d >= minD) continue;
        if (d < 1e-6) {
          const ang = (i * 31 + j * 17) * 0.7;
          dx = Math.cos(ang);
          dy = Math.sin(ang);
          d = 1;
        }
        const push = (minD - d) / 2;
        const ux = dx / d;
        const uy = dy / d;
        if (a.fixed && b.fixed) continue;
        if (a.fixed) {
          b.x += ux * push * 2;
          b.y += uy * push * 2;
        } else if (b.fixed) {
          a.x -= ux * push * 2;
          a.y -= uy * push * 2;
        } else {
          a.x -= ux * push;
          a.y -= uy * push;
          b.x += ux * push;
          b.y += uy * push;
        }
        moved = true;
      }
      if (ellipse && !bodies[i].fixed) {
        const body = bodies[i];
        const rx = ellipse.rx + body.r;
        const ry = ellipse.ry + body.r;
        const nx = body.x / rx;
        const ny = body.y / ry;
        const nd = Math.hypot(nx, ny);
        if (nd < 1) {
          const dirX = nd < 1e-6 ? 0 : nx / nd;
          const dirY = nd < 1e-6 ? -1 : ny / nd;
          body.x = dirX * rx;
          body.y = dirY * ry;
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
}

function computePanBounds(nodes: SpatialCardNode[]): SpatialPanBounds {
  if (nodes.length === 0) {
    return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  }
  let minNX = 0;
  let maxNX = 0;
  let minNY = 0;
  let maxNY = 0;
  for (const n of nodes) {
    minNX = Math.min(minNX, n.x);
    maxNX = Math.max(maxNX, n.x);
    minNY = Math.min(minNY, n.y);
    maxNY = Math.max(maxNY, n.y);
  }
  // Panning by (-node.x, -node.y) brings a node to the origin.
  return {
    minX: -maxNX - PAN_PADDING,
    maxX: -minNX + PAN_PADDING,
    minY: -maxNY - PAN_PADDING,
    maxY: -minNY + PAN_PADDING,
  };
}

function pillSideFor(x: number): 'left' | 'right' {
  return x < 0 ? 'left' : 'right';
}

function buildBlob(
  id: string,
  category: string,
  subcategory: string | null,
  totalCount: number,
  members: SpatialCardNode[],
  padding: number
): SpatialTerritoryBlob {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of members) {
    const r = n.baseSizePx / 2;
    minX = Math.min(minX, n.x - r);
    maxX = Math.max(maxX, n.x + r);
    minY = Math.min(minY, n.y - r);
    maxY = Math.max(maxY, n.y + r);
  }
  if (members.length === 0) {
    minX = maxX = minY = maxY = 0;
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const w = maxX - minX + padding * 2;
  const h = maxY - minY + padding * 2;

  // Inner-edge pill: point on blob ellipse boundary facing (0,0).
  let ux = -cx;
  let uy = -cy;
  const len = Math.hypot(ux, uy);
  if (len < 1e-6) {
    ux = 0;
    uy = -1;
  } else {
    ux /= len;
    uy /= len;
  }
  const t = 1 / Math.sqrt((ux / (w / 2)) ** 2 + (uy / (h / 2)) ** 2);
  const edge = Math.min(t * 0.9, len);
  return {
    id,
    category,
    subcategory,
    isSubcategory: subcategory !== null,
    totalCount,
    x: cx,
    y: cy,
    widthPx: w,
    heightPx: h,
    pillX: cx + ux * edge,
    pillY: cy + uy * edge,
    borderRadiusCss: organicBorderRadius(id),
  };
}

function gradedSize(i: number, n: number, max: number, min: number): number {
  if (n <= 1) return max;
  return Math.round(lerp(max, min, i / (n - 1)));
}

function phyllotaxisPoint(i: number, spacing: number): { x: number; y: number } {
  if (i === 0) return { x: 0, y: 0 };
  const a = i * GOLDEN_ANGLE;
  const r = spacing * Math.sqrt(i);
  return { x: Math.cos(a) * r, y: Math.sin(a) * r };
}

interface CloudSeed {
  symbol: SymbolItem;
  x: number;
  y: number;
  size: number;
  tier: SpatialCardNode['depthTier'];
  category: string;
  subcategory: string | null;
  rank: number;
  fixed?: boolean;
}

function finalizeNodes(seeds: CloudSeed[], gap: number, ellipse?: { rx: number; ry: number }): SpatialCardNode[] {
  const bodies: Body[] = seeds.map((s) => ({ x: s.x, y: s.y, r: s.size / 2, fixed: s.fixed }));
  relaxBodies(bodies, gap, 80, ellipse);
  return seeds.map((s, i) => ({
    symbol: s.symbol,
    x: Math.round(bodies[i].x * 100) / 100,
    y: Math.round(bodies[i].y * 100) / 100,
    baseSizePx: s.size,
    depthTier: s.tier,
    pillSide: pillSideFor(bodies[i].x),
    clusterCategory: s.category,
    clusterSubcategory: s.subcategory,
    rankInCluster: s.rank,
  }));
}

// ---------------------------------------------------------------------------
// Overview (Level 0)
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

const CORE_SIZES = [108, 92, 87, 82];
const PEEK_SIZES = [62, 58, 54, 50, 46];

export function computeOverviewConstellationLayout(
  params: OverviewConstellationParams
): SpatialCloudLayout {
  const w = params.stageWidth ?? DEFAULT_STAGE_WIDTH;
  const h = params.stageHeight ?? DEFAULT_STAGE_HEIGHT;
  const model = buildPickerNeighborhoodModel({
    symbols: params.symbols,
    usageStats: params.usageStats,
    templateId: params.templateId,
    slotId: params.slotId,
    includeAppointmentsZone: params.includeAppointmentsZone,
    coreCount: 4,
    peekCount: 5,
  });

  const anchors5 = [
    { x: -0.3 * w, y: -0.26 * h },
    { x: 0, y: -0.36 * h },
    { x: 0.3 * w, y: -0.26 * h },
    { x: -0.3 * w, y: 0.3 * h },
    { x: 0.3 * w, y: 0.3 * h },
  ];
  const anchors6 = [
    anchors5[0],
    anchors5[1],
    anchors5[2],
    anchors5[3],
    { x: 0, y: 0.38 * h },
    anchors5[4],
  ];
  const anchors = model.zones.length > 5 ? anchors6 : anchors5;

  const seeds: CloudSeed[] = [];
  model.zones.slice(0, anchors.length).forEach((zone, zi) => {
    const anchor = anchors[zi];
    const dirAngle = Math.atan2(anchor.y, anchor.x);
    const coreOffsets = [
      { x: 0, y: 0 },
      { x: Math.cos(dirAngle + Math.PI / 2) * 120, y: Math.sin(dirAngle + Math.PI / 2) * 120 },
      { x: Math.cos(dirAngle - Math.PI / 2) * 120, y: Math.sin(dirAngle - Math.PI / 2) * 120 },
      { x: Math.cos(dirAngle) * 125, y: Math.sin(dirAngle) * 125 },
    ];
    zone.coreCards.forEach((sym, i) => {
      seeds.push({
        symbol: sym,
        x: anchor.x + coreOffsets[i].x,
        y: anchor.y + coreOffsets[i].y,
        size: CORE_SIZES[i],
        tier: i === 0 ? 'hero' : 'foreground',
        category: zone.category,
        subcategory: null,
        rank: i,
      });
    });
    zone.peekCards.forEach((sym, i) => {
      const ang = dirAngle + (i - 2) * 0.5;
      const r = 215 + (i % 2) * 34;
      seeds.push({
        symbol: sym,
        x: anchor.x + Math.cos(ang) * r,
        y: anchor.y + Math.sin(ang) * r,
        size: PEEK_SIZES[i],
        tier: 'receded',
        category: zone.category,
        subcategory: null,
        rank: zone.coreCards.length + i,
      });
    });
  });

  const nodes = finalizeNodes(seeds, 10, { rx: SEARCH_ELLIPSE_RX, ry: SEARCH_ELLIPSE_RY });

  const territories: SpatialTerritoryBlob[] = model.zones.slice(0, anchors.length).map((zone) => {
    const members = nodes.filter((n) => n.clusterCategory === zone.category);
    return buildBlob(`zone:${zone.category}`, zone.category, null, zone.totalCount, members, 34);
  });

  return {
    nodes,
    territories,
    dockCategories: model.dockCategories.map((d) => ({ ...d })),
    panBounds: computePanBounds(nodes),
  };
}

// ---------------------------------------------------------------------------
// Expanded (Level 1 / 2)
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

function phyllotaxisSeeds(
  cards: SymbolItem[],
  category: string,
  subcategory: string | null
): CloudSeed[] {
  return cards.map((sym, i) => {
    const p = phyllotaxisPoint(i, 88);
    return {
      symbol: sym,
      x: p.x,
      y: p.y,
      size: gradedSize(i, cards.length, 132, 68),
      tier: i === 0 ? 'hero' : i < 10 ? 'foreground' : 'receded',
      category,
      subcategory,
      rank: i,
      fixed: i === 0,
    } satisfies CloudSeed;
  });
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

  // Level 2: a single subcategory cloud.
  if (subcategory) {
    const group = model.subcategories.find((s) => s.name === subcategory);
    const cards = group ? group.allCards : [];
    const nodes = finalizeNodes(phyllotaxisSeeds(cards, params.category, subcategory), 26);
    return { nodes, territories: [], dockCategories: [], panBounds: computePanBounds(nodes) };
  }

  const coreSeeds = phyllotaxisSeeds(model.directCards, params.category, null);
  const seeds: CloudSeed[] = [...coreSeeds];

  const subs = model.subcategories;
  if (subs.length > 0) {
    let coreRadius = 0;
    for (const s of coreSeeds) coreRadius = Math.max(coreRadius, Math.hypot(s.x, s.y) + s.size / 2);
    const maxSubCards = Math.max(...subs.map((s) => s.allCards.length));
    const subRadius = 70 * Math.sqrt(Math.max(1, maxSubCards - 1)) + 60;
    const orbit = coreRadius + subRadius + 90;
    subs.forEach((group, si) => {
      const ang = -Math.PI / 2 + (si * 2 * Math.PI) / subs.length;
      const cx = Math.cos(ang) * orbit;
      const cy = Math.sin(ang) * orbit;
      group.allCards.forEach((sym, i) => {
        const p = phyllotaxisPoint(i, 70);
        seeds.push({
          symbol: sym,
          x: cx + p.x,
          y: cy + p.y,
          size: i < 4 ? gradedSize(i, 4, 102, 84) : gradedSize(i - 4, Math.max(1, group.allCards.length - 4), 64, 50),
          tier: i < 4 ? 'foreground' : 'receded',
          category: params.category,
          subcategory: group.name,
          rank: i,
        });
      });
    });
  }

  const nodes = finalizeNodes(seeds, 26);
  const territories = subs.map((group) =>
    buildBlob(
      `sub:${params.category}:${group.name}`,
      params.category,
      group.name,
      group.totalCount,
      nodes.filter((n) => n.clusterSubcategory === group.name),
      30
    )
  );

  return { nodes, territories, dockCategories: [], panBounds: computePanBounds(nodes) };
}

// ---------------------------------------------------------------------------
// Global search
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

export function computeGlobalSearchCloudLayout(params: GlobalSearchCloudParams): SpatialCloudLayout {
  const results = searchAllSymbolsGlobal({
    symbols: params.symbols,
    usageStats: params.usageStats,
    templateId: params.templateId,
    slotId: params.slotId,
    query: params.query,
    categoryLabels: params.categoryLabels,
  });
  const seeds: CloudSeed[] = results.map((sym, i) => {
    const p = phyllotaxisPoint(i, 88);
    return {
      symbol: sym,
      x: p.x,
      y: p.y,
      size: gradedSize(i, results.length, 132, 66),
      tier: i === 0 ? 'hero' : i < 10 ? 'foreground' : 'receded',
      category: sym.category,
      subcategory: sym.subcategory?.trim() || null,
      rank: i,
      fixed: i === 0,
    } satisfies CloudSeed;
  });
  const nodes = finalizeNodes(seeds, 26);
  return { nodes, territories: [], dockCategories: [], panBounds: computePanBounds(nodes) };
}

// ---------------------------------------------------------------------------
// Focal lens
// ---------------------------------------------------------------------------

export interface FocalLensParams {
  node: SpatialCardNode;
  panX: number;
  panY: number;
  isOverview: boolean;
  isHovered?: boolean;
  viewportRadius?: number;
}

const MAGNIFIED_TARGET_PX = 114;

export function evaluateFocalLens(params: FocalLensParams): FocalLensResult {
  const { node, panX, panY, isOverview, isHovered = false } = params;
  const radius = params.viewportRadius ?? 260;
  const dist = Math.hypot(node.x + panX, node.y + panY);
  const tierZ = node.depthTier === 'hero' ? 30 : node.depthTier === 'foreground' ? 20 : 10;

  if (isOverview) {
    const showCapsuleLabel = node.depthTier !== 'receded' || isHovered;
    return {
      effectiveScale: isHovered ? 1.06 : 1,
      effectiveOpacity: node.depthTier === 'receded' && !isHovered ? 0.82 : 1,
      showCapsuleLabel,
      zIndex: tierZ + (isHovered ? 5 : 0),
    };
  }

  const prox = 1 - smoothstep(0, radius * 1.6, dist);
  const target = Math.max(1, MAGNIFIED_TARGET_PX / node.baseSizePx);
  const scale = 1 + (target - 1) * prox + (isHovered ? 0.05 : 0);
  return {
    effectiveScale: scale,
    effectiveOpacity: lerp(0.6, 1, prox),
    showCapsuleLabel: dist < radius,
    zIndex: 10 + Math.round(prox * 20) + (isHovered ? 5 : 0),
  };
}
