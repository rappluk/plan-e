import { ROLE_COLORS, type Person } from '@plan-e/shared';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ensureBootstrapData } from '../db/bootstrap.js';
import { createDatabase, type DatabaseContext } from '../db/index.js';
import { dutyAssignmentsTable, peopleTable } from '../db/schema.js';
import { unlinkUploadIfOwned } from '../lib/multipart.js';

type Gender = 'female' | 'male';

interface FirstNameEntry {
  name: string;
  gender: Gender;
}

const FIRST_NAMES: readonly FirstNameEntry[] = [
  { name: 'Anna', gender: 'female' },
  { name: 'Ben', gender: 'male' },
  { name: 'Clara', gender: 'female' },
  { name: 'David', gender: 'male' },
  { name: 'Elena', gender: 'female' },
  { name: 'Felix', gender: 'male' },
  { name: 'Greta', gender: 'female' },
  { name: 'Hannah', gender: 'female' },
  { name: 'Jonas', gender: 'male' },
  { name: 'Julia', gender: 'female' },
  { name: 'Klara', gender: 'female' },
  { name: 'Lukas', gender: 'male' },
  { name: 'Lea', gender: 'female' },
  { name: 'Leon', gender: 'male' },
  { name: 'Marie', gender: 'female' },
  { name: 'Markus', gender: 'male' },
  { name: 'Max', gender: 'male' },
  { name: 'Mia', gender: 'female' },
  { name: 'Moritz', gender: 'male' },
  { name: 'Nele', gender: 'female' },
  { name: 'Noah', gender: 'male' },
  { name: 'Paul', gender: 'male' },
  { name: 'Paula', gender: 'female' },
  { name: 'Sarah', gender: 'female' },
  { name: 'Simon', gender: 'male' },
  { name: 'Sofia', gender: 'female' },
  { name: 'Tim', gender: 'male' },
  { name: 'Tobias', gender: 'male' },
  { name: 'Tom', gender: 'male' },
  { name: 'Zoe', gender: 'female' },
];

const LAST_NAMES = [
  'Albrecht',
  'Bauer',
  'Becker',
  'Berger',
  'Braun',
  'Fischer',
  'Frank',
  'Fuchs',
  'Hartmann',
  'Hoffmann',
  'Huber',
  'Jung',
  'Keller',
  'Klein',
  'Koch',
  'Krause',
  'Krüger',
  'Lange',
  'Lehmann',
  'Maier',
  'Meyer',
  'Müller',
  'Neumann',
  'Richter',
  'Schäfer',
  'Schmidt',
  'Schneider',
  'Schulz',
  'Wagner',
  'Weber',
];

const STAFF_TITLES = [
  'Betreuung',
  'Pflegefachkraft',
  'Praxisbegleitung',
  'Gruppenleitung',
];

const PORTRAIT_INDEX_LIMIT = 100;
const PORTRAIT_FETCH_TIMEOUT_MS = 5000;

export type PortraitFetcher = (gender: Gender, index: number) => Promise<Buffer | null>;

export interface SeedRandomPeopleOptions {
  staffCount?: number;
  clientCount?: number;
  reset?: boolean;
  uploadsDir?: string;
  fetchPortrait?: PortraitFetcher;
}

export interface SeedRandomPeopleResult {
  createdStaff: Person[];
  createdClients: Person[];
}

function pickRandom<T>(items: readonly T[]): T {
  return items[crypto.randomInt(items.length)];
}

function generateUniqueName(usedNames: Set<string>): { name: string; gender: Gender } {
  for (let attempt = 0; attempt < 200; attempt++) {
    const first = pickRandom(FIRST_NAMES);
    const candidate = `${first.name} ${pickRandom(LAST_NAMES)}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return { name: candidate, gender: first.gender };
    }
  }
  const first = pickRandom(FIRST_NAMES);
  const base = `${first.name} ${pickRandom(LAST_NAMES)}`;
  let suffix = 2;
  while (usedNames.has(`${base} ${suffix}`)) {
    suffix += 1;
  }
  const unique = `${base} ${suffix}`;
  usedNames.add(unique);
  return { name: unique, gender: first.gender };
}

function pickUniquePortraitIndex(usedIndices: Set<number>): number {
  if (usedIndices.size >= PORTRAIT_INDEX_LIMIT) {
    return crypto.randomInt(PORTRAIT_INDEX_LIMIT);
  }
  let idx = crypto.randomInt(PORTRAIT_INDEX_LIMIT);
  while (usedIndices.has(idx)) {
    idx = crypto.randomInt(PORTRAIT_INDEX_LIMIT);
  }
  usedIndices.add(idx);
  return idx;
}

/**
 * Fetches a gender-matched portrait JPEG from randomuser.me, returning null on error/timeout.
 */
async function defaultFetchPortrait(gender: Gender, index: number): Promise<Buffer | null> {
  const folder = gender === 'female' ? 'women' : 'men';
  const url = `https://randomuser.me/api/portraits/${folder}/${index}.jpg`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(PORTRAIT_FETCH_TIMEOUT_MS) });
    if (!res.ok) {
      console.warn(`Warning: portrait download failed (${res.status}) for ${url}; falling back to initials.`);
      return null;
    }
    const contentType = res.headers.get('content-type');
    if (contentType && !contentType.toLowerCase().startsWith('image/')) {
      console.warn(`Warning: unexpected content-type "${contentType}" for ${url}; falling back to initials.`);
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0) {
      console.warn(`Warning: empty portrait response for ${url}; falling back to initials.`);
      return null;
    }
    return buf;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`Warning: could not fetch portrait ${url} (${message}); falling back to initials.`);
    return null;
  }
}

/**
 * Inserts random staff and client records (plus gender-matched portrait photos when `uploadsDir`
 * is provided) into SQLite inside a single transaction.
 * Optionally clears existing people (and owned uploaded photos) when `reset` is true.
 */
export async function seedRandomPeople(
  dbCtx: DatabaseContext,
  options: SeedRandomPeopleOptions = {}
): Promise<SeedRandomPeopleResult> {
  const staffCount = options.staffCount ?? 4;
  const clientCount = options.clientCount ?? 10;
  const reset = options.reset ?? false;
  const fetchPortrait = options.fetchPortrait ?? defaultFetchPortrait;

  const usedNames = reset
    ? new Set<string>()
    : new Set(
        dbCtx.db
          .select({ name: peopleTable.name })
          .from(peopleTable)
          .all()
          .map((r) => r.name)
      );

  const nowIso = new Date().toISOString();
  const planned: Array<{ person: Person; gender: Gender }> = [];

  for (let i = 0; i < staffCount; i++) {
    const { name, gender } = generateUniqueName(usedNames);
    planned.push({
      gender,
      person: {
        id: `person-${crypto.randomUUID().slice(0, 8)}`,
        name,
        role: 'staff',
        photoUrl: null,
        colorHex: ROLE_COLORS.staff,
        staffRoleTitle: STAFF_TITLES[i % STAFF_TITLES.length],
        clientRoom: null,
        createdAt: nowIso,
      },
    });
  }

  for (let i = 0; i < clientCount; i++) {
    const { name, gender } = generateUniqueName(usedNames);
    planned.push({
      gender,
      person: {
        id: `person-${crypto.randomUUID().slice(0, 8)}`,
        name,
        role: 'client',
        photoUrl: null,
        colorHex: ROLE_COLORS.client,
        staffRoleTitle: null,
        clientRoom: `Zimmer ${i + 1}`,
        createdAt: nowIso,
      },
    });
  }

  const writtenFiles: string[] = [];

  if (options.uploadsDir && planned.length > 0) {
    const usedIndices: Record<Gender, Set<number>> = {
      female: new Set<number>(),
      male: new Set<number>(),
    };

    const buffers = await Promise.all(
      planned.map(async ({ gender, person }) => {
        const idx = pickUniquePortraitIndex(usedIndices[gender]);
        try {
          return await fetchPortrait(gender, idx);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          console.warn(`Warning: portrait fetch failed for ${person.name} (${message}); falling back to initials.`);
          return null;
        }
      })
    );

    const peopleDir = path.join(options.uploadsDir, 'people');
    let dirEnsured = false;

    for (let i = 0; i < planned.length; i++) {
      const buf = buffers[i];
      if (!buf || buf.length === 0) continue;

      if (!dirEnsured) {
        fs.mkdirSync(peopleDir, { recursive: true });
        dirEnsured = true;
      }

      const person = planned[i].person;
      const filename = `${person.id}-${crypto.randomUUID().slice(0, 8)}.jpg`;
      const fullPath = path.join(peopleDir, filename);
      fs.writeFileSync(fullPath, buf);
      writtenFiles.push(fullPath);
      person.photoUrl = `/media/uploads/people/${filename}`;
    }
  }

  const createdStaff: Person[] = [];
  const createdClients: Person[] = [];

  const runSeedTx = dbCtx.sqlite.transaction(() => {
    if (reset) {
      if (options.uploadsDir) {
        const existing = dbCtx.db.select().from(peopleTable).all();
        for (const row of existing) {
          unlinkUploadIfOwned(options.uploadsDir, row.photoUrl);
        }
      }
      dbCtx.db.delete(dutyAssignmentsTable).run();
      dbCtx.db.delete(peopleTable).run();
    }

    for (const { person } of planned) {
      dbCtx.db.insert(peopleTable).values(person).run();
      if (person.role === 'staff') {
        createdStaff.push(person);
      } else {
        createdClients.push(person);
      }
    }
  });

  try {
    runSeedTx();
  } catch (err) {
    for (const filePath of writtenFiles) {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }
    throw err;
  }

  return { createdStaff, createdClients };
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  if (args.has('--help') || args.has('-h')) {
    console.log('Usage: npm run seed [-- --reset]');
    console.log('Seeds 4 random employees (staff) and 10 random clients with portrait photos.');
    console.log('Options:');
    console.log('  --reset, -r   Delete existing people (and their photos) before seeding');
    return;
  }

  const reset = args.has('--reset') || args.has('-r');
  const repoRoot = path.resolve(import.meta.dirname, '../../..');
  const dbPath = process.env.DB_PATH ?? path.join(repoRoot, 'data/plan_e.db');
  const uploadsDir = process.env.UPLOADS_DIR ?? path.join(repoRoot, 'data/uploads');

  const dbCtx = createDatabase(dbPath);
  try {
    ensureBootstrapData(dbCtx.db);
    const { createdStaff, createdClients } = await seedRandomPeople(dbCtx, {
      staffCount: 4,
      clientCount: 10,
      reset,
      uploadsDir,
    });

    const total = createdStaff.length + createdClients.length;
    const withPhotos = [...createdStaff, ...createdClients].filter((p) => p.photoUrl !== null).length;

    console.log(
      `${reset ? 'Reset existing people and seeded' : 'Seeded'} ${createdStaff.length} employees and ${createdClients.length} clients (${withPhotos}/${total} with portrait photos) into ${dbPath}:`
    );
    console.log(
      `  Staff (${createdStaff.length}): ${createdStaff.map((p) => p.name).join(', ')}`
    );
    console.log(
      `  Clients (${createdClients.length}): ${createdClients.map((p) => p.name).join(', ')}`
    );
  } finally {
    dbCtx.sqlite.close();
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
