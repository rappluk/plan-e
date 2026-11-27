import { ROLE_COLORS, type Person } from '@plan-e/shared';
import crypto from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ensureBootstrapData } from '../db/bootstrap.js';
import { createDatabase, type DatabaseContext } from '../db/index.js';
import { dutyAssignmentsTable, peopleTable } from '../db/schema.js';
import { unlinkUploadIfOwned } from '../lib/multipart.js';

const FIRST_NAMES = [
  'Anna',
  'Ben',
  'Clara',
  'David',
  'Elena',
  'Felix',
  'Greta',
  'Hannah',
  'Jonas',
  'Julia',
  'Klara',
  'Lukas',
  'Lea',
  'Leon',
  'Marie',
  'Markus',
  'Max',
  'Mia',
  'Moritz',
  'Nele',
  'Noah',
  'Paul',
  'Paula',
  'Sarah',
  'Simon',
  'Sofia',
  'Tim',
  'Tobias',
  'Tom',
  'Zoe',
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

export interface SeedRandomPeopleOptions {
  staffCount?: number;
  clientCount?: number;
  reset?: boolean;
  uploadsDir?: string;
}

export interface SeedRandomPeopleResult {
  createdStaff: Person[];
  createdClients: Person[];
}

function pickRandom<T>(items: readonly T[]): T {
  return items[crypto.randomInt(items.length)];
}

function generateUniqueName(usedNames: Set<string>): string {
  for (let attempt = 0; attempt < 200; attempt++) {
    const candidate = `${pickRandom(FIRST_NAMES)} ${pickRandom(LAST_NAMES)}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
  }
  const base = `${pickRandom(FIRST_NAMES)} ${pickRandom(LAST_NAMES)}`;
  let suffix = 2;
  while (usedNames.has(`${base} ${suffix}`)) {
    suffix += 1;
  }
  const unique = `${base} ${suffix}`;
  usedNames.add(unique);
  return unique;
}

/**
 * Inserts random staff and client records into SQLite inside a single transaction.
 * Optionally clears existing people (and owned uploaded photos) when `reset` is true.
 */
export function seedRandomPeople(
  dbCtx: DatabaseContext,
  options: SeedRandomPeopleOptions = {}
): SeedRandomPeopleResult {
  const staffCount = options.staffCount ?? 4;
  const clientCount = options.clientCount ?? 10;
  const reset = options.reset ?? false;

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

    const usedNames = new Set(
      dbCtx.db
        .select({ name: peopleTable.name })
        .from(peopleTable)
        .all()
        .map((r) => r.name)
    );

    const nowIso = new Date().toISOString();

    for (let i = 0; i < staffCount; i++) {
      const person: Person = {
        id: `person-${crypto.randomUUID().slice(0, 8)}`,
        name: generateUniqueName(usedNames),
        role: 'staff',
        photoUrl: null,
        colorHex: ROLE_COLORS.staff,
        staffRoleTitle: STAFF_TITLES[i % STAFF_TITLES.length],
        clientRoom: null,
        createdAt: nowIso,
      };
      dbCtx.db.insert(peopleTable).values(person).run();
      createdStaff.push(person);
    }

    for (let i = 0; i < clientCount; i++) {
      const person: Person = {
        id: `person-${crypto.randomUUID().slice(0, 8)}`,
        name: generateUniqueName(usedNames),
        role: 'client',
        photoUrl: null,
        colorHex: ROLE_COLORS.client,
        staffRoleTitle: null,
        clientRoom: `Zimmer ${i + 1}`,
        createdAt: nowIso,
      };
      dbCtx.db.insert(peopleTable).values(person).run();
      createdClients.push(person);
    }
  });

  runSeedTx();
  return { createdStaff, createdClients };
}

function main(): void {
  const args = new Set(process.argv.slice(2));
  if (args.has('--help') || args.has('-h')) {
    console.log('Usage: npm run seed [-- --reset]');
    console.log('Seeds 4 random employees (staff) and 10 random clients.');
    console.log('Options:');
    console.log('  --reset, -r   Delete existing people before seeding');
    return;
  }

  const reset = args.has('--reset') || args.has('-r');
  const repoRoot = path.resolve(import.meta.dirname, '../../..');
  const dbPath = process.env.DB_PATH ?? path.join(repoRoot, 'data/plan_e.db');
  const uploadsDir = process.env.UPLOADS_DIR ?? path.join(repoRoot, 'data/uploads');

  const dbCtx = createDatabase(dbPath);
  try {
    ensureBootstrapData(dbCtx.db);
    const { createdStaff, createdClients } = seedRandomPeople(dbCtx, {
      staffCount: 4,
      clientCount: 10,
      reset,
      uploadsDir,
    });

    console.log(
      `${reset ? 'Reset existing people and seeded' : 'Seeded'} ${createdStaff.length} employees and ${createdClients.length} clients into ${dbPath}:`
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
  main();
}
