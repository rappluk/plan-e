import { normalizeCategoryPaths } from '@plan-e/shared';
import fs from 'node:fs';
import path from 'node:path';
import { processSymbolImage } from '../imageProcessor.js';
import type {
  NormalizedSymbol,
  NormalizedSymbolPack,
  PackBuildOptions,
  SymbolImageFormat,
  SymbolPackAdapter,
} from '../types.js';

interface LocalFolderMetadataEntry {
  label?: string;
  category?: string;
  subcategory?: string;
  categoryPaths?: string[][];
  tags?: string[];
  synonyms?: string[];
  translations?: Record<string, string>;
  customProps?: Record<string, unknown>;
}

interface LocalFolderMetadataFile {
  libraryId?: string;
  name?: string;
  description?: string;
  symbols?: Record<string, LocalFolderMetadataEntry>;
}

const SUPPORTED_EXT_MAP: Record<string, SymbolImageFormat> = {
  '.png': 'png',
  '.jpg': 'jpg',
  '.jpeg': 'jpg',
  '.webp': 'webp',
  '.svg': 'svg',
};

function labelFromFilename(filename: string): string {
  const base = path.basename(filename, path.extname(filename));
  return base
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function walkImages(rootDir: string, currentDir = rootDir): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkImages(rootDir, full));
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (ext in SUPPORTED_EXT_MAP) {
        results.push(full);
      }
    }
  }
  return results.sort((a, b) => a.localeCompare(b, 'de'));
}

/**
 * Modular local-folder adapter suitable for METACOM, TEACCH, or any custom symbol pack.
 *
 * Expected directory layouts:
 * - `<inputDir>/<Category>/<Label>.(png|jpg|webp|svg)`
 * - `<inputDir>/<Category>/<Subcategory>/<Label>.(png|jpg|webp|svg)`
 *
 * Optional `<inputDir>/metadata.json` may supply library name, description/attribution,
 * and per-relative-path overrides (`symbols["Category/Label.png"]`).
 */
export const localFolderAdapter: SymbolPackAdapter = {
  id: 'local-folder',
  description:
    'Importiert lokale Ordnerstrukturen (z. B. METACOM, TEACCH oder eigene Sets) mit optionaler metadata.json.',

  async buildPack(options: PackBuildOptions): Promise<NormalizedSymbolPack> {
    if (!options.inputDir) {
      throw new Error('local-folder adapter requires --input <directory>');
    }
    const rootDir = path.resolve(options.inputDir);
    if (!fs.existsSync(rootDir) || !fs.statSync(rootDir).isDirectory()) {
      throw new Error(`Input directory not found: ${rootDir}`);
    }

    const metaPath = path.join(rootDir, 'metadata.json');
    let metaFile: LocalFolderMetadataFile = {};
    if (fs.existsSync(metaPath)) {
      metaFile = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as LocalFolderMetadataFile;
    }

    const targetFormat = options.format ?? 'webp';
    const imagePaths = walkImages(rootDir);
    const limited = options.limit ? imagePaths.slice(0, options.limit) : imagePaths;

    const symbols: NormalizedSymbol[] = [];
    for (const fullPath of limited) {
      const rel = path.relative(rootDir, fullPath).replace(/\\/g, '/');
      const parts = rel.split('/');
      const override = metaFile.symbols?.[rel] ?? {};

      const folderPathSegments = parts.length >= 2 ? parts.slice(0, -1) : ['Allgemein'];
      const rawPaths =
        override.categoryPaths && override.categoryPaths.length > 0
          ? override.categoryPaths
          : override.category?.trim()
            ? [[override.category.trim(), ...(override.subcategory?.trim() ? [override.subcategory.trim()] : [])]]
            : [folderPathSegments];
      const categoryPaths = normalizeCategoryPaths(rawPaths);
      const derivedCategory = categoryPaths[0]?.[0] ?? 'Allgemein';
      const derivedSubcategory = categoryPaths[0]?.[1] ?? null;

      const sourceExt = SUPPORTED_EXT_MAP[path.extname(fullPath).toLowerCase()];
      const rawBuf = fs.readFileSync(fullPath);
      const processed = await processSymbolImage(rawBuf, {
        targetFormat,
        sourceExt,
        maxDimension: 500,
      });

      symbols.push({
        externalId: rel,
        label: override.label?.trim() || labelFromFilename(fullPath) || rel,
        category: derivedCategory,
        subcategory: derivedSubcategory,
        categoryPaths,
        tags: override.tags ?? [],
        synonyms: override.synonyms ?? [],
        translations: override.translations ?? {},
        customProps: override.customProps ?? {},
        imageBuffer: processed.buffer,
        imageExt: processed.ext,
      });
    }

    const folderSlug = path
      .basename(rootDir)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'custom-pack';

    return {
      libraryId: options.libraryId ?? metaFile.libraryId ?? `lib-${folderSlug}`,
      name: options.name ?? metaFile.name ?? path.basename(rootDir),
      description: options.description ?? metaFile.description ?? '',
      symbols,
    };
  },
};
