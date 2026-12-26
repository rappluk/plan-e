import path from 'node:path';
import { createDatabase } from '../../db/index.js';
import { arasaacAdapter } from './adapters/arasaac.js';
import { localFolderAdapter } from './adapters/localFolder.js';
import { importPackDirect, writePlanELibZip } from './packEngine.js';
import type { PackBuildOptions, PackScope, SymbolPackAdapter } from './types.js';

const ADAPTERS: Record<string, SymbolPackAdapter> = {
  [arasaacAdapter.id]: arasaacAdapter,
  [localFolderAdapter.id]: localFolderAdapter,
};

function getArgValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1) return undefined;
  return args[idx + 1];
}

function hasFlag(args: string[], flag: string): boolean {
  return args.includes(flag);
}

function printHelp(): void {
  console.log(`
Usage:
  npm run symbols:import -- --adapter <name> [options]

Adapters:
${Object.values(ADAPTERS)
  .map((a) => `  - ${a.id}: ${a.description}`)
  .join('\n')}

Options:
  --adapter <id>          Adapter to run (required: ${Object.keys(ADAPTERS).join(' | ')})
  --direct                Import directly & idempotently into SQLite + data/uploads/
  --zip <path>            Export portable .plan-e-lib.zip archive
  --scope <curated|full>  Catalog scope for remote adapters (default: curated)
  --format <webp|png|svg> Output image format (default: webp, 500px max)
  --limit <number>        Optional max symbol count
  --input <dir>           Input folder for local-folder adapter
  --library-id <id>       Override library ID
  --name <name>           Override library display name
  --description <text>    Override library description / attribution text
  --concurrency <n>       Download concurrency for remote adapters (default: 10)
  --help                  Show this help message
`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (hasFlag(args, '--help') || args.length === 0) {
    printHelp();
    return;
  }

  const adapterId = getArgValue(args, '--adapter');
  if (!adapterId || !ADAPTERS[adapterId]) {
    console.error(
      `Unknown or missing --adapter "${adapterId ?? ''}". Available: ${Object.keys(ADAPTERS).join(', ')}`
    );
    process.exit(1);
  }

  const direct = hasFlag(args, '--direct');
  const zipPath = getArgValue(args, '--zip');
  if (!direct && !zipPath) {
    console.error('Please specify at least one output mode: --direct and/or --zip <path>');
    process.exit(1);
  }

  const rawScope = getArgValue(args, '--scope');
  const scope: PackScope = rawScope === 'full' ? 'full' : 'curated';

  const rawFormat = getArgValue(args, '--format');
  const format =
    rawFormat === 'png' || rawFormat === 'svg' || rawFormat === 'webp'
      ? rawFormat
      : 'webp';

  const rawLimit = getArgValue(args, '--limit');
  const limit = rawLimit ? Number.parseInt(rawLimit, 10) : undefined;
  const rawConcurrency = getArgValue(args, '--concurrency');
  const concurrency = rawConcurrency ? Number.parseInt(rawConcurrency, 10) : undefined;

  const buildOptions: PackBuildOptions = {
    scope,
    format,
    limit: Number.isFinite(limit) && (limit ?? 0) > 0 ? limit : undefined,
    concurrency: Number.isFinite(concurrency) && (concurrency ?? 0) > 0 ? concurrency : undefined,
    inputDir: getArgValue(args, '--input'),
    libraryId: getArgValue(args, '--library-id'),
    name: getArgValue(args, '--name'),
    description: getArgValue(args, '--description'),
    onProgress: (msg) => console.log(`[${adapterId}] ${msg}`),
  };

  const adapter = ADAPTERS[adapterId];
  const pack = await adapter.buildPack(buildOptions);

  if (zipPath) {
    const res = writePlanELibZip(pack, zipPath);
    const sizeMb = (res.sizeBytes / (1024 * 1024)).toFixed(2);
    console.log(
      `[packEngine] Wrote ${res.symbolCount} symbols (${sizeMb} MB) to ${res.outputPath}`
    );
  }

  if (direct) {
    const repoRoot = path.resolve(import.meta.dirname, '../../../..');
    const dbPath = path.join(repoRoot, 'data/plan_e.db');
    const uploadsDir = path.join(repoRoot, 'data/uploads');
    const dbCtx = createDatabase(dbPath);
    try {
      const res = importPackDirect(dbCtx, uploadsDir, pack);
      console.log(
        `[packEngine] Direct import complete for "${res.libraryId}": ${res.inserted} inserted, ${res.updated} updated (${res.total} total).`
      );
    } finally {
      dbCtx.sqlite.close();
    }
  }
}

main().catch((err) => {
  console.error('[symbols:import] Fatal error:', err);
  process.exit(1);
});
