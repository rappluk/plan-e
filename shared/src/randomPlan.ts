import {
  getClientSlotAppointmentState,
  hasClientEndedDayBeforeSlot,
  timeToMinutes,
} from './appointmentOverlap.js';
import { minutesToTime } from './displayTimeline.js';
import type {
  AssociationCard,
  Duty,
  Person,
  SaveDailyPlanInput,
  SymbolItem,
  Template,
  TemplateSlot,
} from './schemas.js';
import { getSymbolCategoryPaths } from './symbolCategories.js';
import {
  cleanSlotEntriesForPublish,
  cleanSpecialAppointmentsForPublish,
  isActivityPlanningSlot,
} from './wizardSteps.js';

export interface BuildRandomizedPlanParams {
  templates: Template[];
  people: Person[];
  symbols: SymbolItem[];
  duties: Duty[];
  todayDate?: string;
  templateId?: string;
  rng?: () => number;
  createCardId?: () => string;
}

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickRandom<T>(items: readonly T[], rng: () => number): T | undefined {
  if (items.length === 0) return undefined;
  return items[Math.floor(rng() * items.length)];
}

function matchCategoryPool(
  symbols: readonly SymbolItem[],
  exactKeys: readonly string[],
  categorySubstrings: readonly string[]
): SymbolItem[] {
  const exactSet = new Set(exactKeys.map((k) => k.toLowerCase()));
  const subs = categorySubstrings.map((s) => s.toLowerCase());
  return symbols.filter((s) => {
    const segments = getSymbolCategoryPaths(s)
      .flat()
      .map((seg) => seg.trim().toLowerCase());
    if (segments.some((seg) => exactSet.has(seg))) return true;
    return segments.some((seg) => subs.some((token) => seg.includes(token)));
  });
}

function resolveSlotPreferredPool(
  symbols: readonly SymbolItem[],
  pickerCategory: string | null | undefined,
  fallback: SymbolItem[]
): SymbolItem[] {
  const target = pickerCategory?.trim().toLowerCase();
  if (!target || target === 'all') return fallback;
  const matched = symbols.filter((s) =>
    getSymbolCategoryPaths(s).some((p) =>
      p.some((seg) => seg.trim().toLowerCase() === target)
    )
  );
  return matched.length > 0 ? matched : fallback;
}

const MEAL_STAPLE_LABELS = new Set([
  'frühstück',
  'mittagessen',
  'abendessen',
  'tee-zeit',
  'mahlzeit',
  'vesper',
]);

function buildRandomSpecialAppointments(
  template: Template,
  presentClientIds: string[],
  appointmentSymbols: SymbolItem[],
  rng: () => number,
  createCardId: () => string
): AssociationCard[] {
  if (
    !template.enableSpecialAppointments ||
    presentClientIds.length === 0 ||
    appointmentSymbols.length === 0
  ) {
    return [];
  }

  const timedChronologySlots = template.slots
    .filter(
      (s): s is TemplateSlot & { startTime: string; endTime: string } =>
        s.section === 'chronology' && Boolean(s.startTime) && Boolean(s.endTime)
    )
    .slice()
    .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

  const activitySlots = timedChronologySlots.filter(
    (s) =>
      isActivityPlanningSlot(s.slotType) &&
      timeToMinutes(s.endTime) - timeToMinutes(s.startTime) >= 60
  );

  const clientPool = shuffle(presentClientIds, rng);
  const rawAppointments: AssociationCard[] = [];

  // Appointment 1: Partial overlap inside a long activity slot (or 10:30-11:00 fallback)
  const firstClientId = clientPool[0];
  const firstSymbol = pickRandom(appointmentSymbols, rng);
  if (firstClientId && firstSymbol) {
    const targetSlot = pickRandom(activitySlots, rng);
    let startTime = '10:30';
    let endTime = '11:00';
    if (targetSlot) {
      const sStart = timeToMinutes(targetSlot.startTime);
      const sEnd = timeToMinutes(targetSlot.endTime);
      const offset = rng() < 0.5 ? 30 : 45;
      const duration = rng() < 0.5 ? 15 : 30;
      const aStart = Math.min(sStart + offset, sEnd - 20);
      const aEnd = Math.min(sEnd - 15, aStart + duration);
      if (aEnd > aStart) {
        startTime = minutesToTime(aStart);
        endTime = minutesToTime(aEnd);
      }
    }
    rawAppointments.push({
      id: createCardId(),
      symbols: [{ symbolId: firstSymbol.id, role: 'primary' }],
      staffIds: [],
      clientIds: [firstClientId],
      startTime,
      endTime,
    });
  }

  // Appointment 2 (optional when >= 2 present clients)
  if (presentClientIds.length >= 2) {
    const secondClientId = clientPool[1];
    const secondSymbol = pickRandom(appointmentSymbols, rng);
    if (secondClientId && secondSymbol) {
      const gaps: Array<{ start: number; end: number }> = [];
      for (let i = 0; i < timedChronologySlots.length - 1; i++) {
        const currEnd = timeToMinutes(timedChronologySlots[i].endTime);
        const nextStart = timeToMinutes(timedChronologySlots[i + 1].startTime);
        if (nextStart - currEnd >= 20) {
          gaps.push({ start: currEnd, end: nextStart });
        }
      }

      const lateSlots = timedChronologySlots.filter(
        (s) => timeToMinutes(s.startTime) >= 14 * 60
      );

      type ApptKind = 'between' | 'full' | 'ends_day';
      const candidates: ApptKind[] = [];
      if (gaps.length > 0) candidates.push('between');
      if (activitySlots.length > 0) candidates.push('full');
      if (
        presentClientIds.length >= 4 &&
        secondClientId !== presentClientIds[0] &&
        lateSlots.length > 0
      ) {
        candidates.push('ends_day');
      }

      const chosenKind = pickRandom(candidates, rng);
      if (chosenKind === 'between') {
        const gap = pickRandom(gaps, rng)!;
        const duration = Math.min(20, gap.end - gap.start);
        const start = gap.start + Math.floor((gap.end - gap.start - duration) / 2);
        rawAppointments.push({
          id: createCardId(),
          symbols: [{ symbolId: secondSymbol.id, role: 'primary' }],
          staffIds: [],
          clientIds: [secondClientId],
          startTime: minutesToTime(start),
          endTime: minutesToTime(start + duration),
        });
      } else if (chosenKind === 'full') {
        const fullSlot = pickRandom(activitySlots, rng)!;
        rawAppointments.push({
          id: createCardId(),
          symbols: [{ symbolId: secondSymbol.id, role: 'primary' }],
          staffIds: [],
          clientIds: [secondClientId],
          startTime: fullSlot.startTime,
          endTime: fullSlot.endTime,
        });
      } else if (chosenKind === 'ends_day') {
        const lateSlot = pickRandom(lateSlots, rng)!;
        rawAppointments.push({
          id: createCardId(),
          symbols: [{ symbolId: secondSymbol.id, role: 'primary' }],
          staffIds: [],
          clientIds: [secondClientId],
          startTime: lateSlot.startTime,
          endsDay: true,
        });
      }
    }
  }

  return cleanSpecialAppointmentsForPublish(rawAppointments, presentClientIds);
}

/**
 * Generates a randomized, realistic `SaveDailyPlanInput` with sensible defaults
 * for dev testing (attendance, optional special appointments, meals, duties,
 * and activity groups with optional alternatives).
 */
export function buildRandomizedDailyPlan(
  params: BuildRandomizedPlanParams
): SaveDailyPlanInput {
  const { templates, people, symbols, duties } = params;
  const rng = params.rng ?? Math.random;

  let counter = 0;
  const createCardId =
    params.createCardId ??
    (() => {
      counter += 1;
      return `rand-card-${counter}-${Math.floor(rng() * 1e6).toString(36)}`;
    });

  if (templates.length === 0) {
    throw new Error('No templates available to generate a plan');
  }

  // 1. Template selection
  const template =
    (params.templateId
      ? templates.find((t) => t.id === params.templateId)
      : undefined) ??
    templates.find((t) => t.id === 'tpl-basic') ??
    templates[0];

  // 2. Attendance
  const allStaff = people.filter((p) => p.role === 'staff');
  const allClients = people.filter((p) => p.role === 'client');

  let presentStaffIds = allStaff.map((s) => s.id);
  if (allStaff.length >= 3 && rng() < 0.35) {
    const absentIdx = Math.floor(rng() * allStaff.length);
    presentStaffIds = presentStaffIds.filter((_, idx) => idx !== absentIdx);
  }

  let presentClientIds = allClients.map((c) => c.id);
  if (allClients.length >= 4) {
    const maxAbsent = Math.min(2, Math.floor(allClients.length * 0.25));
    const absentCount = Math.floor(rng() * (maxAbsent + 1));
    if (absentCount > 0) {
      // Keep index 0 present so single-client dev tablet displays remain populated
      const candidateIndices = allClients
        .slice(1)
        .map((_, idx) => idx + 1);
      const absentIndices = new Set(shuffle(candidateIndices, rng).slice(0, absentCount));
      presentClientIds = presentClientIds.filter((_, idx) => !absentIndices.has(idx));
    }
  }

  // 3. Symbol pools (library-agnostic: supports legacy keys + ARASAAC/German native categories)
  const foodSymbolsRaw = matchCategoryPool(
    symbols,
    ['food'],
    [
      'gastronomie',
      'speisen',
      'getränke',
      'ernährung',
      'lebensmittel',
      'obst',
      'gemüse',
      'dessert',
      'backen',
      'essen',
      'trinken',
    ]
  );
  const mealCategoryRaw = matchCategoryPool(symbols, ['meals', 'mahlzeiten'], ['mahlzeit']);
  const mealLabelMatches = symbols.filter((s) =>
    MEAL_STAPLE_LABELS.has(s.label.trim().toLowerCase())
  );
  const mealSymbolsRaw =
    mealCategoryRaw.length > 0 ? mealCategoryRaw : mealLabelMatches;

  const foodSymbols =
    foodSymbolsRaw.length > 0
      ? foodSymbolsRaw
      : mealSymbolsRaw.length > 0
        ? mealSymbolsRaw
        : symbols;

  const mealSymbols = mealSymbolsRaw.length > 0 ? mealSymbolsRaw : foodSymbols;

  const activitySymbolsRaw = matchCategoryPool(
    symbols,
    ['activities'],
    [
      'aktivität',
      'bewegung',
      'sport',
      'hobby',
      'freizeit',
      'spiel',
      'musik',
      'alltagsroutine',
      'geschäfte & orte',
      'landverkehr',
      'lernaufgabe',
      'ausflug',
      'feste & feiern',
    ]
  );
  const activitySymbols = activitySymbolsRaw.length > 0 ? activitySymbolsRaw : symbols;

  const dutySymbolsRaw = matchCategoryPool(
    symbols,
    ['duties'],
    ['dienst', 'hausarbeit', 'reinigung', 'kochen & küche', 'küche']
  );
  const dutySymbols = dutySymbolsRaw.length > 0 ? dutySymbolsRaw : symbols;

  const apptSymbolsRaw = matchCategoryPool(
    symbols,
    ['appointments', 'therapy', 'hygiene'],
    [
      'termin',
      'therapie',
      'medizin',
      'untersuchung',
      'gesundheit',
      'körperpflege',
      'hygiene',
      'pflege',
    ]
  );
  const appointmentSymbols =
    apptSymbolsRaw.length > 0 ? apptSymbolsRaw : activitySymbols;

  const mealOrFoodIds = new Set([...mealSymbolsRaw, ...foodSymbolsRaw].map((s) => s.id));
  const infoSymbolsRaw = symbols.filter((s) => !mealOrFoodIds.has(s.id));
  const infoSymbols = infoSymbolsRaw.length > 0 ? infoSymbolsRaw : symbols;

  // 4. Special Appointments
  const specialAppointmentPool = resolveSlotPreferredPool(
    symbols,
    template.specialAppointmentsPickerCategory,
    appointmentSymbols
  );
  const specialAppointments = buildRandomSpecialAppointments(
    template,
    presentClientIds,
    specialAppointmentPool,
    rng,
    createCardId
  );

  // 5. Slot Entries
  const rawSlotEntries: Record<string, AssociationCard[]> = {};

  for (const slot of template.slots) {
    if (slot.fillMode === 'fixed') {
      rawSlotEntries[slot.id] = [
        {
          id: createCardId(),
          symbols: slot.fixedSymbolId
            ? [{ symbolId: slot.fixedSymbolId, role: 'primary' }]
            : [],
          staffIds: [],
          clientIds: [],
        },
      ];
      continue;
    }

    if (slot.slotType === 'meal') {
      const slotFoodPool = resolveSlotPreferredPool(
        symbols,
        slot.pickerCategory,
        foodSymbols
      );
      const primaryId = slot.fixedSymbolId ?? pickRandom(mealSymbols, rng)?.id;
      const cardSymbols: AssociationCard['symbols'] = primaryId
        ? [{ symbolId: primaryId, role: 'primary' }]
        : [];
      const availableFoods = shuffle(slotFoodPool, rng).filter(
        (s) => s.id !== primaryId
      );
      const foodCount = Math.min(availableFoods.length, rng() < 0.5 ? 1 : 2);
      for (let i = 0; i < foodCount; i++) {
        cardSymbols.push({ symbolId: availableFoods[i].id, role: 'food' });
      }
      rawSlotEntries[slot.id] = [
        {
          id: createCardId(),
          symbols: cardSymbols,
          staffIds: [],
          clientIds: [],
        },
      ];
      continue;
    }

    if (slot.slotType === 'info') {
      const slotInfoPool = resolveSlotPreferredPool(
        symbols,
        slot.pickerCategory,
        infoSymbols
      );
      const symbolId = slot.fixedSymbolId ?? pickRandom(slotInfoPool, rng)?.id;
      rawSlotEntries[slot.id] = [
        {
          id: createCardId(),
          symbols: symbolId ? [{ symbolId, role: 'primary' }] : [],
          staffIds: [],
          clientIds: [],
        },
      ];
      continue;
    }

    if (slot.slotType === 'duty') {
      const duty = slot.dutyId
        ? duties.find((d) => d.id === slot.dutyId)
        : undefined;
      const excludedSet = new Set(duty?.excludedClientIds ?? []);
      const eligibleClients = presentClientIds.filter(
        (cid) => !excludedSet.has(cid)
      );
      const count = Math.min(duty?.assigneeCount ?? 1, eligibleClients.length);
      const chosenClients = shuffle(eligibleClients, rng).slice(0, count);
      const slotDutyPool = resolveSlotPreferredPool(
        symbols,
        duty?.pickerCategory ?? slot.pickerCategory,
        dutySymbols
      );
      const symbolId =
        duty?.symbolId ??
        slot.fixedSymbolId ??
        pickRandom(slotDutyPool, rng)?.id;

      rawSlotEntries[slot.id] = [
        {
          id: createCardId(),
          symbols: symbolId ? [{ symbolId, role: 'primary' }] : [],
          staffIds: [],
          clientIds: chosenClients,
        },
      ];
      continue;
    }

    // Activity slots
    const eligibleClients = presentClientIds.filter((cid) => {
      if (hasClientEndedDayBeforeSlot(slot, cid, specialAppointments)) return false;
      if (getClientSlotAppointmentState(slot, cid, specialAppointments).isFullOverlap) {
        return false;
      }
      return true;
    });

    let groupCount: number;
    if (presentStaffIds.length === 0 && eligibleClients.length === 0) {
      groupCount = 1;
    } else {
      const maxGroups = Math.min(
        3,
        Math.max(1, presentStaffIds.length),
        Math.max(1, eligibleClients.length)
      );
      const minGroups = Math.min(2, maxGroups);
      groupCount = minGroups + Math.floor(rng() * (maxGroups - minGroups + 1));
    }

    const groups: AssociationCard[] = Array.from({ length: groupCount }, () => ({
      id: createCardId(),
      symbols: [],
      staffIds: [],
      clientIds: [],
    }));

    const shuffledStaff = shuffle(presentStaffIds, rng);
    shuffledStaff.forEach((staffId, idx) => {
      groups[idx % groupCount].staffIds.push(staffId);
    });

    const shuffledClients = shuffle(eligibleClients, rng);
    shuffledClients.forEach((clientId, idx) => {
      groups[idx % groupCount].clientIds.push(clientId);
    });

    const slotActivityPool = resolveSlotPreferredPool(
      symbols,
      slot.pickerCategory,
      activitySymbols
    );
    const slotAltPool = resolveSlotPreferredPool(
      symbols,
      slot.alternativePickerCategory ?? slot.pickerCategory,
      slotActivityPool
    );
    const shuffledActivities = shuffle(slotActivityPool, rng);
    groups.forEach((group, idx) => {
      const primary =
        shuffledActivities.length > 0
          ? shuffledActivities[idx % shuffledActivities.length]
          : undefined;
      if (primary) {
        group.symbols.push({ symbolId: primary.id, role: 'primary' });
      } else if (slot.fixedSymbolId) {
        group.symbols.push({ symbolId: slot.fixedSymbolId, role: 'primary' });
      }

      if (slot.allowAlternative && slotAltPool.length > 0) {
        const primaryId = group.symbols[0]?.symbolId;
        const altCandidates = slotAltPool.filter((s) => s.id !== primaryId);
        const altSymbol =
          altCandidates.length > 0
            ? pickRandom(altCandidates, rng)
            : pickRandom(slotAltPool, rng);
        if (altSymbol) {
          group.symbols.push({ symbolId: altSymbol.id, role: 'alternative' });
        }
      }
    });

    rawSlotEntries[slot.id] = groups;
  }

  const slotEntries = cleanSlotEntriesForPublish(
    template,
    rawSlotEntries,
    presentStaffIds,
    presentClientIds,
    specialAppointments
  );

  return {
    status: 'published',
    templateId: template.id,
    presentClientIds,
    presentStaffIds,
    slotEntries,
    specialAppointments,
    confirmResetOverrides: true,
  };
}
