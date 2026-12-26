export type SymbolImageFormat = 'webp' | 'png' | 'svg' | 'jpg';

export interface NormalizedSymbol {
  /** Stable identifier inside the source pack (used for idempotent direct re-imports). */
  externalId: string;
  /** Primary display label (German). */
  label: string;
  /** Native pack primary category (kept as-is per Decision 3B). */
  category: string;
  /** Optional primary subcategory within the category. */
  subcategory?: string | null;
  /** Full hierarchical multi-category paths (e.g. [["Bewegung", "Verkehr", "Landverkehr"]]). */
  categoryPaths?: string[][];
  tags: string[];
  synonyms: string[];
  /** Language code -> localized label (e.g. en, tr, uk, ru, pl, fr). */
  translations: Record<string, string>;
  customProps?: Record<string, unknown>;
  imageBuffer: Buffer;
  imageExt: SymbolImageFormat;
}

export interface NormalizedCategoryMeta {
  colorHex?: string;
  imageBuffer?: Buffer;
  imageExt?: SymbolImageFormat;
}

export interface NormalizedSymbolPack {
  /** Stable library ID for idempotent direct DB upserts (e.g. "lib-arasaac"). */
  libraryId: string;
  name: string;
  /** Attribution, license, and source description stored directly in SymbolLibrary.description. */
  description: string;
  categories?: Record<string, NormalizedCategoryMeta>;
  symbols: NormalizedSymbol[];
}

export type PackScope = 'curated' | 'full';

export interface PackBuildOptions {
  /** Output image format (default: "webp" 500px). */
  format?: 'webp' | 'png' | 'svg';
  /** Scope filter for adapters that support curated vs. full catalogs. */
  scope?: PackScope;
  /** Optional cap on number of symbols (useful for smoke tests / previews). */
  limit?: number;
  /** Input directory path for local folder adapters (e.g. METACOM / TEACCH exports). */
  inputDir?: string;
  /** Override library ID. */
  libraryId?: string;
  /** Override library display name. */
  name?: string;
  /** Override library description / attribution text. */
  description?: string;
  /** Optional cache directory for remote downloads. */
  cacheDir?: string;
  /** Max concurrent asset downloads for remote adapters. */
  concurrency?: number;
  /** Optional progress callback. */
  onProgress?: (message: string) => void;
}

export interface SymbolPackAdapter {
  id: string;
  description: string;
  buildPack(options: PackBuildOptions): Promise<NormalizedSymbolPack>;
}
