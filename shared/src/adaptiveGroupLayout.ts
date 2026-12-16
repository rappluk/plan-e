export interface GroupCardMetrics {
  width: number;
  height: number;
}

export interface AdaptiveGroupLayoutOptions {
  /** Measured natural (unscaled) dimensions of each card in display order */
  items: GroupCardMetrics[];
  /** Available container inner width in CSS px */
  containerWidth: number;
  /** Available container inner height in CSS px, or null for auto-height containers */
  containerHeight: number | null;
  /** Base horizontal gap between adjacent cards in the same row (unscaled px) */
  gapX?: number;
  /** Base vertical gap between wrapped rows (unscaled px) */
  gapY?: number;
  /** Minimum allowed uniform scale factor */
  minScale?: number;
  /** Maximum allowed uniform scale factor */
  maxScale?: number;
  /**
   * Comfort readability scale threshold. Below this threshold, wrapping onto
   * additional rows is accepted as soon as it improves card size (>= 3%).
   * Above this threshold, wrapping requires a substantial improvement (>= 12%)
   * so fewer horizontal rows stay preferred when cards are already comfortable.
   */
  comfortScale?: number;
  /**
   * In auto-height mode (containerHeight === null), the minimum readable scale
   * targeted before wrapping onto additional rows.
   */
  autoWrapTargetScale?: number;
}

export interface AdaptiveGroupLayoutResult {
  /** Order-preserving partition of item indices (0..N-1) into visual rows */
  rows: number[][];
  /** Uniform scale factor applied identically across all cards and gaps */
  scale: number;
  /** Unscaled width of the widest row */
  contentWidth: number;
  /** Unscaled total height across all rows plus vertical row gaps */
  contentHeight: number;
  /** Scaled rendered width (contentWidth * scale) */
  scaledWidth: number;
  /** Scaled rendered height (contentHeight * scale) */
  scaledHeight: number;
}

interface RowPartitionCandidate {
  rows: number[][];
  contentWidth: number;
  contentHeight: number;
  scale: number;
}

interface DpState {
  maxW: number;
  variance: number;
  topHeavy: number;
  prev: number;
}

const EPSILON = 1e-6;

function clampScale(rawScale: number, minScale: number, maxScale: number): number {
  if (!Number.isFinite(rawScale) || rawScale <= 0) return minScale;
  const clamped = Math.min(maxScale, Math.max(minScale, rawScale));
  return Math.max(minScale, Math.floor(clamped * 1000) / 1000);
}

/**
 * Computes the optimal order-preserving partition of `items` into exactly `rowCount`
 * non-empty rows, minimizing the widest row width (with tie-breaking favoring
 * balanced row widths and slightly fuller upper rows).
 */
function partitionIntoRows(
  items: GroupCardMetrics[],
  rowCount: number,
  gapX: number,
  gapY: number
): { rows: number[][]; contentWidth: number; contentHeight: number } {
  const n = items.length;
  if (rowCount <= 1 || n <= 1) {
    let w = 0;
    let h = 0;
    const indices: number[] = [];
    for (let i = 0; i < n; i++) {
      indices.push(i);
      w += items[i].width + (i > 0 ? gapX : 0);
      if (items[i].height > h) h = items[i].height;
    }
    return {
      rows: n > 0 ? [indices] : [],
      contentWidth: w,
      contentHeight: h,
    };
  }

  const effectiveRows = Math.min(rowCount, n);
  const prefixW = new Array<number>(n + 1).fill(0);
  for (let i = 0; i < n; i++) {
    prefixW[i + 1] = prefixW[i] + items[i].width;
  }

  const rowWidth = (start: number, end: number): number => {
    const count = end - start;
    if (count <= 0) return 0;
    return prefixW[end] - prefixW[start] + gapX * (count - 1);
  };

  const totalItemWidth = prefixW[n];
  const idealRowWidth =
    (totalItemWidth + gapX * Math.max(0, n - effectiveRows)) / effectiveRows;

  // dp[r][j] = best partition of items[0..j-1] into r rows (1-indexed r)
  const dp: Array<Array<DpState | null>> = Array.from(
    { length: effectiveRows + 1 },
    () => new Array<DpState | null>(n + 1).fill(null)
  );

  // Base case: r = 1
  for (let j = 1; j <= n - effectiveRows + 1; j++) {
    const w = rowWidth(0, j);
    const diff = w - idealRowWidth;
    dp[1][j] = {
      maxW: w,
      variance: diff * diff,
      topHeavy: 0, // row index 0 * w = 0
      prev: 0,
    };
  }

  const isBetter = (a: DpState, b: DpState | null): boolean => {
    if (!b) return true;
    if (Math.abs(a.maxW - b.maxW) > 0.5) return a.maxW < b.maxW;
    if (Math.abs(a.variance - b.variance) > 1) return a.variance < b.variance;
    return a.topHeavy < b.topHeavy - EPSILON;
  };

  for (let r = 2; r <= effectiveRows; r++) {
    const rowIdx = r - 1;
    const minJ = r;
    const maxJ = n - (effectiveRows - r);
    for (let j = minJ; j <= maxJ; j++) {
      let best: DpState | null = null;
      for (let i = r - 1; i <= j - 1; i++) {
        const prevState = dp[r - 1][i];
        if (!prevState) continue;
        const w = rowWidth(i, j);
        const diff = w - idealRowWidth;
        const cand: DpState = {
          maxW: Math.max(prevState.maxW, w),
          variance: prevState.variance + diff * diff,
          topHeavy: prevState.topHeavy + rowIdx * w,
          prev: i,
        };
        if (isBetter(cand, best)) {
          best = cand;
        }
      }
      dp[r][j] = best;
    }
  }

  // Reconstruct rows
  const rows: number[][] = [];
  let cursor = n;
  for (let r = effectiveRows; r >= 1; r--) {
    const state = dp[r][cursor];
    const start = state ? state.prev : Math.max(0, cursor - 1);
    const indices: number[] = [];
    for (let k = start; k < cursor; k++) {
      indices.push(k);
    }
    rows.push(indices);
    cursor = start;
  }
  rows.reverse();

  let contentWidth = 0;
  let contentHeight = 0;
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    let rw = 0;
    let rh = 0;
    for (let k = 0; k < row.length; k++) {
      const item = items[row[k]];
      rw += item.width + (k > 0 ? gapX : 0);
      if (item.height > rh) rh = item.height;
    }
    if (rw > contentWidth) contentWidth = rw;
    contentHeight += rh + (r > 0 ? gapY : 0);
  }

  return { rows, contentWidth, contentHeight };
}

/**
 * Computes an economical, uniformly-scaled layout for a collection of group
 * cards inside a read-only display panel.
 *
 * - Prefers a single horizontal row when cards remain comfortably readable and
 *   wrapping would not meaningfully enlarge them.
 * - Automatically wraps into balanced rows when many groups would otherwise
 *   shrink below a comfortable size while vertical space is available.
 * - Guarantees that every card and inter-group gap shares one uniform scale.
 */
export function computeAdaptiveGroupLayout(
  options: AdaptiveGroupLayoutOptions
): AdaptiveGroupLayoutResult {
  const {
    items,
    containerWidth,
    containerHeight,
    gapX = 112,
    gapY = 84,
    minScale = 0.2,
    maxScale = 1.25,
    comfortScale = 0.65,
    autoWrapTargetScale = 0.65,
  } = options;

  if (items.length === 0 || containerWidth <= 0) {
    return {
      rows: [],
      scale: 1,
      contentWidth: 0,
      contentHeight: 0,
      scaledWidth: 0,
      scaledHeight: 0,
    };
  }

  const sanitizedItems = items.map((item) => ({
    width: Math.max(1, item.width),
    height: Math.max(1, item.height),
  }));

  // Small safety margin prevents 1px sub-pixel border clipping on scaled layers.
  const safeW = Math.max(1, containerWidth - 2);
  const safeH =
    containerHeight !== null && Number.isFinite(containerHeight) && containerHeight > 0
      ? Math.max(1, containerHeight - 2)
      : null;

  const maxCandidateRows = Math.min(sanitizedItems.length, 8);
  const candidates: RowPartitionCandidate[] = [];

  for (let r = 1; r <= maxCandidateRows; r++) {
    const part = partitionIntoRows(sanitizedItems, r, gapX, gapY);
    const scaleW = safeW / Math.max(1, part.contentWidth);
    const scaleH =
      safeH !== null ? safeH / Math.max(1, part.contentHeight) : Number.POSITIVE_INFINITY;
    const rawScale = Math.min(scaleW, scaleH);
    const scale = clampScale(rawScale, minScale, maxScale);
    candidates.push({
      rows: part.rows,
      contentWidth: part.contentWidth,
      contentHeight: part.contentHeight,
      scale,
    });
  }

  let chosen = candidates[0];

  if (safeH === null) {
    // Auto-height mode: pick the fewest rows that reach the readable target scale.
    const readable = candidates.find((c) => c.scale >= autoWrapTargetScale - EPSILON);
    if (readable) {
      chosen = readable;
    } else {
      for (let i = 1; i < candidates.length; i++) {
        if (candidates[i].scale > chosen.scale + 0.01) {
          chosen = candidates[i];
        }
      }
    }
  } else {
    // Bounded-height mode: start with single row and only add rows when wrapping
    // meaningfully increases the uniform card scale.
    for (let i = 1; i < candidates.length; i++) {
      const cand = candidates[i];
      const belowComfort = chosen.scale < comfortScale - EPSILON;
      const gainRatio = chosen.scale > 0 ? cand.scale / chosen.scale : Number.POSITIVE_INFINITY;
      if ((belowComfort && gainRatio >= 1.03) || gainRatio >= 1.12) {
        chosen = cand;
      }
    }
  }

  return {
    rows: chosen.rows,
    scale: chosen.scale,
    contentWidth: chosen.contentWidth,
    contentHeight: chosen.contentHeight,
    scaledWidth: chosen.contentWidth * chosen.scale,
    scaledHeight: chosen.contentHeight * chosen.scale,
  };
}

/**
 * Computes a balanced maximum number of person tiles per internal row inside
 * a group card. Strongly prefers keeping people on a single horizontal row
 * (avoiding awkward multi-line gaps, especially when embedded appointments sit
 * under one client) and only wraps unusually large groups symmetrically.
 */
export function computeBalancedPeoplePerRow(
  peopleCount: number,
  cardCount: number
): number {
  if (peopleCount <= 0) return 1;
  const maxSingleRow = cardCount <= 1 ? 8 : cardCount === 2 ? 7 : 6;
  if (peopleCount <= maxSingleRow) {
    return peopleCount;
  }
  const rows = Math.ceil(peopleCount / maxSingleRow);
  return Math.ceil(peopleCount / rows);
}
