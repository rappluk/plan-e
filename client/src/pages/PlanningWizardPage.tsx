import {
  DndContext,
  MeasuringStrategy,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import type {
  AssociationCard,
  BootstrapPayload,
  CardSymbolRef,
  DutyAutoAssignMode,
  IsoWeekday,
  Person,
  PersonRole,
  RecurrenceType,
  RecurringAppointment,
  Template,
  TemplateSlot,
} from '@plan-e/shared';
import {
  assignClientToCardInSlot,
  assignPersonToNewCardInSlot,
  assignStaffToCardInSlot,
  buildWizardSteps,
  cleanSlotEntriesForPublish,
  cleanSpecialAppointmentsForPublish,
  computeDefaultAttendanceForDate,
  ensureSlotEntriesForTemplate,
  formatLocalizedDate,
  getClientDayEndingAppointment,
  getClientSlotAppointmentState,
  getInitialWizardStepIndex,
  hasClientEndedDayBeforeSlot,
  hasNonDefaultSymbols,
  isActivityPlanningSlot,
  isClientEligibleForDuties,
  isNoteSymbolRef,
  isSlotConfigured,
  pruneEndedClientsFromSlotEntries,
  removePersonFromCardInSlot,
  resolveSlotWizardHint,
  setCardNoteByRole,
  setCardSymbolByRole,
  slotAcceptsPeople,
  sortClientsForDutyPool,
  SPECIAL_APPOINTMENTS_SLOT_KEY,
  splitDutyPoolClients,
  syncRecurringAppointmentsForAttendance,
  syncSlotEntriesForStaffToggle,
} from '@plan-e/shared';
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  ChevronDown,
  Clock,
  Eye,
  Home,
  Pencil,
  Save,
  Send,
  Shuffle,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { AlwaysVisibleScrollArea } from '../components/AlwaysVisibleScrollArea';
import { DisplayPreviewModal } from '../components/DisplayPreviewModal';
import { NoteCardModal } from '../components/NoteCardModal';
import { PersonAvatar } from '../components/PersonAvatar';
import { SymbolPickerModal } from '../components/SymbolPickerModal';
import { WizardStepInfoBar } from '../components/WizardStepInfoBar';
import {
  Button,
  ConfirmDialog,
  ModalShell,
} from '../components/ui';
import { ActivityPinboardStep } from '../components/wizard/ActivityPinboardStep';
import {
  AdjacentPeopleModal,
  AttendanceStepSection,
  OneDayPersonModal,
} from '../components/wizard/AttendanceStepSection';
import {
  SpecialAppointmentModal,
  SpecialAppointmentsStep,
} from '../components/wizard/SpecialAppointmentModal';
import {
  TrashDropZone,
  WizardDragOverlay,
} from '../components/wizard/WizardDndPrimitives';
import {
  DutyStepWorkspace,
  InfoSlotEditor,
  MealSlotEditor,
  ReviewStepSection,
  TemplateSelectionStep,
} from '../components/wizard/WizardSlotSteps';
import {
  TRASH_DROPPABLE_ID,
  getCardSymbolRefLabel,
  makeCardId,
  trashAwareCollisionDetection,
  type ActiveSymbolDragItem,
  type ActivitySymbolRole,
  type ClientActivityApptMeta,
  type WizardDropData,
} from '../components/wizard/wizardDndTypes';
import {
  autoAssignDuty,
  createRecurringAppointment,
  deleteRecurringAppointment,
  fetchBootstrap,
  fetchDutyHistory,
  saveDailyPlan,
} from '../lib/api';

const DND_MEASURING_CONFIG = {
  droppable: { strategy: MeasuringStrategy.WhileDragging },
};

const DND_AUTO_SCROLL_CONFIG = { interval: 16 };

type PickerTarget =
  | { mode: 'assoc_primary'; slotId: string; cardId: string }
  | { mode: 'assoc_alternative'; slotId: string; cardId: string }
  | { mode: 'meal_add_food'; slotId: string; cardId: string }
  | {
      mode: 'meal_replace_food';
      slotId: string;
      cardId: string;
      foodIndex: number;
    }
  | { mode: 'appointment_draft' };

type EditingNoteTarget =
  | { mode: 'assoc_primary'; slotId: string; cardId: string; initialText: string }
  | {
      mode: 'assoc_alternative';
      slotId: string;
      cardId: string;
      initialText: string;
    }
  | {
      mode: 'meal_replace_food';
      slotId: string;
      cardId: string;
      foodIndex: number;
      initialText: string;
    }
  | { mode: 'appointment_draft'; initialText: string };

function serializeWizardState(state: {
  templateId: string;
  presentClientIds: string[];
  presentStaffIds: string[];
  slotEntries: Record<string, AssociationCard[]>;
  specialAppointments: AssociationCard[];
}): string {
  return JSON.stringify(state);
}

export function PlanningWizardPage() {
  const { t, i18n } = useTranslation();
  const { date: routeDate } = useParams<{ date: string }>();
  const navigate = useNavigate();

  const [boot, setBoot] = useState<BootstrapPayload | null>(null);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [returnToReview, setReturnToReview] = useState<boolean>(false);
  const [presentClientIds, setPresentClientIds] = useState<string[]>([]);
  const [presentStaffIds, setPresentStaffIds] = useState<string[]>([]);
  const [templateId, setTemplateId] = useState<string>('');
  const [expandedTemplateIds, setExpandedTemplateIds] = useState<Set<string>>(
    () => new Set()
  );
  const [slotEntries, setSlotEntries] = useState<
    Record<string, AssociationCard[]>
  >({});
  const [specialAppointments, setSpecialAppointments] = useState<
    AssociationCard[]
  >([]);
  const [appointmentDraftSymbolId, setAppointmentDraftSymbolId] = useState<
    string | null
  >(null);
  const [appointmentDraftNoteText, setAppointmentDraftNoteText] = useState<
    string | null
  >(null);
  const [editingNoteTarget, setEditingNoteTarget] =
    useState<EditingNoteTarget | null>(null);
  const [editingBlockingAppt, setEditingBlockingAppt] =
    useState<AssociationCard | null>(null);
  const [blockingApptNotice, setBlockingApptNotice] = useState<{
    client: Person;
    appointment: AssociationCard;
  } | null>(null);
  const [dutyLastAssignedByDutyId, setDutyLastAssignedByDutyId] = useState<
    Record<string, Record<string, string | null>>
  >({});
  const [dutyMetaBySlotId, setDutyMetaBySlotId] = useState<
    Record<string, { autoFilled: boolean; shortfall: boolean }>
  >({});
  const [dutyBusyBySlotId, setDutyBusyBySlotId] = useState<
    Record<string, DutyAutoAssignMode | null>
  >({});
  const autoFilledDutySlotsRef = useRef<Set<string>>(new Set());
  const fetchedDutyHistoryRef = useRef<Set<string>>(new Set());
  const dismissedRecurringRuleIdsRef = useRef<Set<string>>(new Set());
  const [oneDayModalState, setOneDayModalState] = useState<{
    role: PersonRole;
    slotId?: string;
    cardId?: string;
  } | null>(null);
  const [addPeopleModalRole, setAddPeopleModalRole] =
    useState<PersonRole | null>(null);
  const skipNextDropAnimationRef = useRef(false);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
  const [saving, setSaving] = useState(false);
  const [jumpToLastPageSignal, setJumpToLastPageSignal] = useState(0);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const stepMenuRef = useRef<HTMLDivElement>(null);
  const [stepMenuOpen, setStepMenuOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [baselineSnapshot, setBaselineSnapshot] = useState<string>('');
  const [pendingLeaveTarget, setPendingLeaveTarget] = useState<string | null>(
    null
  );
  const [leaveDiscardConfirmOpen, setLeaveDiscardConfirmOpen] = useState(false);
  const [leaveSaving, setLeaveSaving] = useState(false);
  const [pendingDeleteCard, setPendingDeleteCard] = useState<{
    slot: TemplateSlot;
    card: AssociationCard;
  } | null>(null);
  const [pendingClearAlternative, setPendingClearAlternative] = useState<{
    slotId: string;
    card: AssociationCard;
  } | null>(null);
  const [exitingCardIds, setExitingCardIds] = useState<Set<string>>(
    () => new Set()
  );
  const exitTimersRef = useRef<Map<string, number>>(new Map());
  const prefilledStaffByCardIdRef = useRef<Map<string, string[]>>(new Map());

  useEffect(() => {
    const timers = exitTimersRef.current;
    return () => {
      for (const timerId of timers.values()) {
        window.clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  const scheduleCardExit = useCallback((slotId: string, cardId: string) => {
    if (exitTimersRef.current.has(cardId)) return;
    setExitingCardIds((prev) => {
      if (prev.has(cardId)) return prev;
      const next = new Set(prev);
      next.add(cardId);
      return next;
    });
    const timerId = window.setTimeout(() => {
      exitTimersRef.current.delete(cardId);
      setSlotEntries((prev) => ({
        ...prev,
        [slotId]: (prev[slotId] ?? []).filter((c) => c.id !== cardId),
      }));
      setExitingCardIds((prev) => {
        if (!prev.has(cardId)) return prev;
        const next = new Set(prev);
        next.delete(cardId);
        return next;
      });
    }, 200);
    exitTimersRef.current.set(cardId, timerId);
  }, []);

  const stripExitingCards = useCallback(
    (
      entries: Record<string, AssociationCard[]>
    ): Record<string, AssociationCard[]> => {
      if (exitingCardIds.size === 0) return entries;
      const next: Record<string, AssociationCard[]> = {};
      for (const [slotId, cards] of Object.entries(entries)) {
        next[slotId] = cards.filter((c) => !exitingCardIds.has(c.id));
      }
      return next;
    },
    [exitingCardIds]
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  const clearDragBodyState = useCallback(() => {
    document.body.classList.remove('is-dragging');
    delete document.body.dataset.dragRole;
  }, []);

  useEffect(() => {
    return () => {
      clearDragBodyState();
    };
  }, [clearDragBodyState]);

  useEffect(() => {
    let cancelled = false;
    setReturnToReview(false);
    autoFilledDutySlotsRef.current.clear();
    fetchedDutyHistoryRef.current.clear();
    dismissedRecurringRuleIdsRef.current.clear();
    void (async () => {
      const data = await fetchBootstrap(routeDate);
      if (cancelled) return;
      setBoot(data);
      const effectiveDate = routeDate ?? data.todayDate;
      const tplId = data.todayPlan?.templateId ?? data.templates[0]?.id ?? '';
      const activeTpl =
        data.templates.find((tpl) => tpl.id === tplId) ?? data.templates[0];
      const resolvedTplId = activeTpl?.id ?? tplId;
      setTemplateId(resolvedTplId);
      setExpandedTemplateIds(resolvedTplId ? new Set([resolvedTplId]) : new Set());

      const hasExistingTodayPlan = Boolean(
        data.todayPlan && (!routeDate || routeDate === data.todayDate)
      );
      const hasPublishedTodayPlan = Boolean(
        data.todayPlan?.status === 'published' &&
          (!routeDate || routeDate === data.todayDate)
      );

      let initPresentClientIds: string[];
      let initPresentStaffIds: string[];
      let initSpecialAppointments: AssociationCard[];
      let initSlotEntries: Record<string, AssociationCard[]>;

      if (hasExistingTodayPlan && data.todayPlan) {
        initPresentClientIds = data.todayPlan.presentClientIds;
        initPresentStaffIds = data.todayPlan.presentStaffIds;
        initSpecialAppointments = data.todayPlan.specialAppointments ?? [];
        initSlotEntries = activeTpl
          ? ensureSlotEntriesForTemplate(
              activeTpl,
              data.todayPlan.slotEntries,
              data.todayPlan.presentStaffIds,
              makeCardId
            )
          : data.todayPlan.slotEntries;
      } else {
        const defaults = computeDefaultAttendanceForDate(
          data.people,
          effectiveDate
        );
        initPresentStaffIds = defaults.presentStaffIds;
        initPresentClientIds = defaults.presentClientIds;
        initSpecialAppointments = syncRecurringAppointmentsForAttendance({
          rules: data.recurringAppointments ?? [],
          dateStr: effectiveDate,
          presentClientIds: initPresentClientIds,
          existingCards: [],
          dismissedRuleIds: dismissedRecurringRuleIdsRef.current,
          createCardId: makeCardId,
        });
        initSlotEntries = activeTpl
          ? ensureSlotEntriesForTemplate(
              activeTpl,
              {},
              initPresentStaffIds,
              makeCardId
            )
          : {};
      }

      const initTemplateId = activeTpl?.id ?? tplId;
      const initialPrefilledMap = new Map<string, string[]>();
      if (activeTpl) {
        for (const tplSlot of activeTpl.slots) {
          for (const card of initSlotEntries[tplSlot.id] ?? []) {
            if (
              !hasNonDefaultSymbols(tplSlot, card) &&
              card.clientIds.length === 0 &&
              !card.label?.trim() &&
              card.staffIds.length <= 1
            ) {
              initialPrefilledMap.set(card.id, [...card.staffIds]);
            }
          }
        }
      }
      prefilledStaffByCardIdRef.current = initialPrefilledMap;
      setPresentClientIds(initPresentClientIds);
      setPresentStaffIds(initPresentStaffIds);
      setSpecialAppointments(initSpecialAppointments);
      setSlotEntries(initSlotEntries);
      setBaselineSnapshot(
        serializeWizardState({
          templateId: initTemplateId,
          presentClientIds: initPresentClientIds,
          presentStaffIds: initPresentStaffIds,
          slotEntries: initSlotEntries,
          specialAppointments: initSpecialAppointments,
        })
      );

      const initialSteps = activeTpl
        ? buildWizardSteps(data.templates, activeTpl)
        : [];
      setStepIndex(
        getInitialWizardStepIndex(initialSteps, hasPublishedTodayPlan)
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [routeDate]);

  const targetDate = routeDate ?? boot?.todayDate ?? '';
  const activeTemplate = useMemo(
    () =>
      boot?.templates.find((tpl) => tpl.id === templateId) ??
      boot?.templates[0],
    [boot, templateId]
  );

  const steps = useMemo(
    () =>
      boot && activeTemplate
        ? buildWizardSteps(boot.templates, activeTemplate)
        : [],
    [boot, activeTemplate]
  );
  const reviewStepIndex = useMemo(() => {
    const idx = steps.findIndex((s) => s.kind === 'review');
    return idx >= 0 ? idx : Math.max(0, steps.length - 1);
  }, [steps]);
  const safeStepIndex = Math.min(stepIndex, Math.max(0, steps.length - 1));
  const currentStep = steps[safeStepIndex];

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({
      top: 0,
      behavior: 'instant' as ScrollBehavior,
    });
  }, [safeStepIndex]);

  useEffect(() => {
    setStepMenuOpen(false);
  }, [safeStepIndex]);

  useEffect(() => {
    if (!stepMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        stepMenuRef.current &&
        !stepMenuRef.current.contains(event.target as Node)
      ) {
        setStepMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setStepMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [stepMenuOpen]);

  const isLoaded = Boolean(boot && activeTemplate && currentStep);

  const symbolsById = useMemo(
    () => new Map((boot?.symbols ?? []).map((s) => [s.id, s])),
    [boot]
  );

  const dutiesById = useMemo(
    () => new Map((boot?.duties ?? []).map((d) => [d.id, d])),
    [boot]
  );

  // Auto-fill Duty slots once on first entry if unplanned, and load history dates
  useEffect(() => {
    if (
      !isLoaded ||
      currentStep?.kind !== 'slot' ||
      currentStep.slot.slotType !== 'duty' ||
      !currentStep.slot.dutyId ||
      !targetDate
    ) {
      return;
    }

    const slot = currentStep.slot;
    const dutyId = slot.dutyId!;
    const existingCards = slotEntries[slot.id] ?? [];
    const hasAssignedClients = existingCards.some(
      (c) => c.clientIds.length > 0
    );
    let cancelled = false;

    if (
      !hasAssignedClients &&
      !autoFilledDutySlotsRef.current.has(slot.id) &&
      presentClientIds.length > 0
    ) {
      autoFilledDutySlotsRef.current.add(slot.id);
      fetchedDutyHistoryRef.current.add(dutyId);
      setDutyBusyBySlotId((prev) => ({ ...prev, [slot.id]: 'longest_since' }));
      void autoAssignDuty(dutyId, {
        date: targetDate,
        presentClientIds,
        mode: 'longest_since',
      })
        .then((res) => {
          if (cancelled) return;
          setDutyLastAssignedByDutyId((prev) => ({
            ...prev,
            [dutyId]: res.lastAssignedByClientId,
          }));
          setDutyMetaBySlotId((prev) => ({
            ...prev,
            [slot.id]: { autoFilled: true, shortfall: res.shortfall },
          }));
          setSlotEntries((prev) => {
            const currCards = prev[slot.id] ?? [];
            if (currCards.some((c) => c.clientIds.length > 0)) {
              return prev;
            }
            const baseCard = currCards[0] ?? {
              id: makeCardId(),
              symbols: slot.fixedSymbolId
                ? [{ symbolId: slot.fixedSymbolId, role: 'primary' as const }]
                : [],
              staffIds: [],
              clientIds: [],
            };
            return {
              ...prev,
              [slot.id]: [
                {
                  ...baseCard,
                  staffIds: [],
                  clientIds: res.assignedClientIds,
                },
              ],
            };
          });
        })
        .finally(() => {
          if (!cancelled) {
            setDutyBusyBySlotId((prev) => ({ ...prev, [slot.id]: null }));
          }
        });
    } else if (!fetchedDutyHistoryRef.current.has(dutyId)) {
      fetchedDutyHistoryRef.current.add(dutyId);
      void fetchDutyHistory(dutyId, targetDate).then((hist) => {
        if (cancelled) return;
        setDutyLastAssignedByDutyId((prev) => ({
          ...prev,
          [dutyId]: hist.lastAssignedByClientId,
        }));
      });
    }

    return () => {
      cancelled = true;
    };
  }, [isLoaded, currentStep, targetDate, presentClientIds, slotEntries]);

  const allStaff = useMemo(
    () => (boot?.people ?? []).filter((p) => p.role === 'staff'),
    [boot]
  );
  const allClients = useMemo(
    () => (boot?.people ?? []).filter((p) => p.role === 'client'),
    [boot]
  );

  const presentStaff = useMemo(() => {
    const set = new Set(presentStaffIds);
    return allStaff.filter((p) => set.has(p.id));
  }, [allStaff, presentStaffIds]);

  const presentClients = useMemo(() => {
    const set = new Set(presentClientIds);
    return allClients.filter((p) => set.has(p.id));
  }, [allClients, presentClientIds]);

  const activeSlotId =
    currentStep?.kind === 'slot' ? currentStep.slot.id : null;
  const activeSlot = currentStep?.kind === 'slot' ? currentStep.slot : null;
  const activeSlotIsDuty = activeSlot?.slotType === 'duty';
  const activeSlotIsActivity = Boolean(
    activeSlot && isActivityPlanningSlot(activeSlot.slotType)
  );
  const activeDuty = activeSlot?.dutyId
    ? dutiesById.get(activeSlot.dutyId)
    : undefined;

  const staffMap = useMemo(
    () => new Map(presentStaff.map((p) => [p.id, p])),
    [presentStaff]
  );
  const clientMap = useMemo(
    () => new Map(presentClients.map((p) => [p.id, p])),
    [presentClients]
  );
  const allClientsById = useMemo(
    () => new Map(allClients.map((p) => [p.id, p])),
    [allClients]
  );
  const chronologySlots = useMemo(
    () =>
      (activeTemplate?.slots ?? []).filter(
        (s) => s.section !== 'plan_info' && Boolean(s.startTime)
      ),
    [activeTemplate]
  );
  const extraStaffForPopover = useMemo(() => {
    const presentStaffIdSet = new Set(presentStaffIds);
    return allStaff.filter((p) => !presentStaffIdSet.has(p.id));
  }, [allStaff, presentStaffIds]);
  const extraClientsForPopover = useMemo(() => {
    const presentClientIdSet = new Set(presentClientIds);
    return allClients.filter((p) => !presentClientIdSet.has(p.id));
  }, [allClients, presentClientIds]);

  const activeSlotCards = useMemo(
    () => (activeSlot ? (slotEntries[activeSlot.id] ?? []) : []),
    [activeSlot, slotEntries]
  );

  const dutyExcludedSet = useMemo(
    () =>
      new Set([
        ...(activeDuty?.excludedClientIds ?? []),
        ...presentClients
          .filter((c) => !isClientEligibleForDuties(c))
          .map((c) => c.id),
      ]),
    [activeDuty?.excludedClientIds, presentClients]
  );

  const dutyLastAssignedMap = useMemo(
    () =>
      activeSlot?.dutyId
        ? (dutyLastAssignedByDutyId[activeSlot.dutyId] ?? {})
        : {},
    [activeSlot?.dutyId, dutyLastAssignedByDutyId]
  );

  const dutyHasLoadedHistory = Boolean(
    activeSlot?.dutyId && dutyLastAssignedByDutyId[activeSlot.dutyId]
  );

  const dutySortedClients = useMemo(
    () =>
      activeSlotIsDuty
        ? sortClientsForDutyPool(
            presentClients,
            dutyExcludedSet,
            dutyLastAssignedMap
          )
        : presentClients,
    [activeSlotIsDuty, dutyExcludedSet, dutyLastAssignedMap, presentClients]
  );

  const {
    longestSinceClients: dutyLongestSinceClients,
    remainingClients: dutyRemainingClients,
  } = useMemo(() => {
    if (!activeSlotIsDuty) {
      return {
        longestSinceClients: [] as Person[],
        remainingClients: presentClients,
      };
    }
    return splitDutyPoolClients(
      dutySortedClients,
      dutyExcludedSet,
      activeDuty?.assigneeCount ?? 1,
      dutyHasLoadedHistory
    );
  }, [
    activeDuty?.assigneeCount,
    activeSlotIsDuty,
    dutyExcludedSet,
    dutyHasLoadedHistory,
    dutySortedClients,
    presentClients,
  ]);

  const longestSinceClientIds = useMemo(
    () => new Set(dutyLongestSinceClients.map((c) => c.id)),
    [dutyLongestSinceClients]
  );

  const slotPresentClients = useMemo(() => {
    if (
      !activeSlot ||
      activeSlotIsDuty ||
      !activeSlot.startTime ||
      activeSlot.section === 'plan_info'
    ) {
      return presentClients;
    }
    return presentClients.filter(
      (c) => !hasClientEndedDayBeforeSlot(activeSlot, c.id, specialAppointments)
    );
  }, [activeSlot, activeSlotIsDuty, presentClients, specialAppointments]);

  const partialAppointmentsByClientId = useMemo(() => {
    const map = new Map<string, AssociationCard[]>();
    if (!activeSlot || activeSlotIsDuty || !activeSlot.startTime) {
      return map;
    }
    for (const client of slotPresentClients) {
      const state = getClientSlotAppointmentState(
        activeSlot,
        client.id,
        specialAppointments
      );
      if (state.partialAppointments.length > 0) {
        map.set(client.id, state.partialAppointments);
      }
    }
    return map;
  }, [activeSlot, activeSlotIsDuty, slotPresentClients, specialAppointments]);

  const activityClientApptMetaById = useMemo(() => {
    const map = new Map<string, ClientActivityApptMeta>();
    if (!activeSlot || activeSlotIsDuty) {
      return map;
    }

    for (const person of presentClients) {
      const endedAppt =
        activeSlot.startTime && activeSlot.section !== 'plan_info'
          ? getClientDayEndingAppointment(
              activeSlot,
              person.id,
              specialAppointments
            )
          : null;
      if (endedAppt) {
        const endedActivityLabel =
          endedAppt.label ||
          getCardSymbolRefLabel(endedAppt.symbols[0], symbolsById);
        const endedPillText = t('wizard.endedDayPill', {
          time: endedAppt.startTime ?? '',
        });
        map.set(person.id, {
          disabled: true,
          blockingAppointment: endedAppt,
          overlayBadge: {
            title: t('wizard.endedDayOverlayTitle'),
            time: endedAppt.startTime
              ? t('wizard.endedDayOverlayTime', {
                  time: endedAppt.startTime,
                })
              : '',
            activity: endedActivityLabel,
            tone: 'red',
          },
          badgeTitle: `${endedPillText}${
            endedActivityLabel ? ` (${endedActivityLabel})` : ''
          } – ${t('wizard.endedDayClickHint')}`,
        });
        continue;
      }

      const apptState = getClientSlotAppointmentState(
        activeSlot,
        person.id,
        specialAppointments
      );
      const fullAppt = apptState.fullAppointments[0];
      const partialAppt = apptState.partialAppointments[0];
      const fullTimeLabel = fullAppt
        ? `${fullAppt.startTime ?? ''}${
            fullAppt.endTime ? `–${fullAppt.endTime}` : ''
          }`
        : '';
      const fullActivityLabel = fullAppt
        ? fullAppt.label ||
          getCardSymbolRefLabel(fullAppt.symbols[0], symbolsById)
        : '';
      const partialTimeRange = partialAppt?.startTime
        ? `${partialAppt.startTime}${
            partialAppt.endTime ? `–${partialAppt.endTime}` : ''
          }`
        : undefined;
      const partialLabel = partialAppt
        ? `${partialTimeRange ?? ''} ${
            partialAppt.label ||
            getCardSymbolRefLabel(partialAppt.symbols[0], symbolsById)
          }`.trim()
        : undefined;

      map.set(person.id, {
        disabled: apptState.isFullOverlap,
        blockingAppointment: apptState.isFullOverlap ? fullAppt : undefined,
        overlayBadge: apptState.isFullOverlap
          ? {
              title: t('wizard.fullOverlapTitle'),
              time: fullTimeLabel,
              activity: fullActivityLabel,
            }
          : undefined,
        partialTimeOnly: apptState.isFullOverlap ? undefined : partialTimeRange,
        badgeText: apptState.isFullOverlap ? undefined : partialLabel,
        badgeTitle:
          apptState.isFullOverlap && fullAppt
            ? `${t('wizard.fullOverlapBadge', {
                time: fullTimeLabel,
              })}${
                fullActivityLabel ? ` (${fullActivityLabel})` : ''
              } – ${t('wizard.endedDayClickHint')}`
            : partialLabel,
      });
    }
    return map;
  }, [
    activeSlot,
    activeSlotIsDuty,
    presentClients,
    specialAppointments,
    symbolsById,
    t,
  ]);

  const currentSlotAssignedClientSet = useMemo(() => {
    const set = new Set<string>();
    if (!activeSlotId) return set;
    for (const card of slotEntries[activeSlotId] ?? []) {
      for (const cid of card.clientIds) {
        set.add(cid);
      }
    }
    return set;
  }, [activeSlotId, slotEntries]);

  const handleBlockedClientClick = useCallback(
    (client: Person, appointment: AssociationCard) => {
      setBlockingApptNotice({ client, appointment });
    },
    []
  );

  const updateCard = useCallback((slotId: string, nextCard: AssociationCard) => {
    setDutyMetaBySlotId((prev) =>
      prev[slotId]?.autoFilled
        ? { ...prev, [slotId]: { ...prev[slotId], autoFilled: false } }
        : prev
    );
    setSlotEntries((prev) => ({
      ...prev,
      [slotId]: (prev[slotId] ?? []).map((c) =>
        c.id === nextCard.id ? nextCard : c
      ),
    }));
  }, []);

  const handlePickPrimarySymbol = useCallback(
    (slotId: string, cardId: string) => {
      const card = (slotEntries[slotId] ?? []).find((c) => c.id === cardId);
      const primaryRef = card?.symbols.find((s) => s.role === 'primary');
      if (isNoteSymbolRef(primaryRef) && primaryRef?.noteText) {
        setEditingNoteTarget({
          mode: 'assoc_primary',
          slotId,
          cardId,
          initialText: primaryRef.noteText,
        });
        return;
      }
      setPickerTarget({ mode: 'assoc_primary', slotId, cardId });
    },
    [slotEntries]
  );

  const handlePickAlternativeSymbol = useCallback(
    (slotId: string, cardId: string) => {
      const card = (slotEntries[slotId] ?? []).find((c) => c.id === cardId);
      const altRef = card?.symbols.find((s) => s.role === 'alternative');
      if (isNoteSymbolRef(altRef) && altRef?.noteText) {
        setEditingNoteTarget({
          mode: 'assoc_alternative',
          slotId,
          cardId,
          initialText: altRef.noteText,
        });
        return;
      }
      setPickerTarget({ mode: 'assoc_alternative', slotId, cardId });
    },
    [slotEntries]
  );

  const handleClearAlternative = useCallback(
    (slotId: string, card: AssociationCard) => {
      setPendingClearAlternative({ slotId, card });
    },
    []
  );

  const handleAssignStaff = useCallback(
    (slot: TemplateSlot, cardId: string, staffId: string) => {
      setSlotEntries((prev) => ({
        ...prev,
        [slot.id]: assignStaffToCardInSlot(
          slot,
          prev[slot.id] ?? [],
          cardId,
          staffId
        ),
      }));
    },
    []
  );

  const handleOpenOneDayStaff = useCallback(
    (slotId: string, cardId: string) => {
      setOneDayModalState({ role: 'staff', slotId, cardId });
    },
    []
  );

  const handleOpenOneDayClient = useCallback(
    (slotId: string, cardId: string) => {
      setOneDayModalState({ role: 'client', slotId, cardId });
    },
    []
  );

  const addCardToSlot = useCallback((slot: TemplateSlot) => {
    setSlotEntries((prev) => ({
      ...prev,
      [slot.id]: [
        ...(prev[slot.id] ?? []),
        {
          id: makeCardId(),
          symbols: slot.fixedSymbolId
            ? [{ symbolId: slot.fixedSymbolId, role: 'primary' }]
            : [],
          staffIds: [],
          clientIds: [],
        },
      ],
    }));
    setJumpToLastPageSignal((n) => n + 1);
  }, []);

  const requestRemoveCardFromSlot = useCallback(
    (slot: TemplateSlot, card: AssociationCard) => {
      const isModified =
        hasNonDefaultSymbols(slot, card) ||
        card.clientIds.length > 0 ||
        Boolean(card.label?.trim()) ||
        (() => {
          const initialStaff =
            prefilledStaffByCardIdRef.current.get(card.id) ?? [];
          return (
            card.staffIds.length !== initialStaff.length ||
            card.staffIds.some((id) => !initialStaff.includes(id))
          );
        })();

      if (isModified) {
        setPendingDeleteCard({ slot, card });
        return;
      }
      scheduleCardExit(slot.id, card.id);
    },
    [scheduleCardExit]
  );

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      skipNextDropAnimationRef.current = false;
      const activeData = event.active.data.current as
        | ActiveSymbolDragItem
        | {
            kind?: undefined;
            person?: Person;
            sourceSlotId?: string;
            sourceCardId?: string;
          }
        | undefined;
      if (activeData?.kind === 'card-symbol') {
        document.body.classList.add('is-dragging');
        document.body.dataset.dragRole = 'symbol';
      } else if (activeData?.person) {
        document.body.classList.add('is-dragging');
        document.body.dataset.dragRole = activeData.person.role;
      } else {
        clearDragBodyState();
      }
    },
    [clearDragBodyState]
  );

  const handleDragCancel = useCallback(() => {
    skipNextDropAnimationRef.current = false;
    clearDragBodyState();
  }, [clearDragBodyState]);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      clearDragBodyState();
      const activeData = event.active.data.current as
        | ActiveSymbolDragItem
        | {
            kind?: undefined;
            person?: Person;
            sourceSlotId?: string;
            sourceCardId?: string;
          }
        | undefined;
      const dropData = event.over?.data.current as WizardDropData | undefined;

      if (dropData?.kind === 'pinboard-page') {
        // Releasing directly on a page switcher button cancels the drop cleanly
        skipNextDropAnimationRef.current = false;
        return;
      }

      if (activeData?.kind === 'card-symbol') {
        const {
          slotId: srcSlotId,
          cardId: srcCardId,
          symbolRole: srcRole,
          symbol: draggedSymbol,
          noteText: draggedNoteText,
        } = activeData;

        const applyCardRefByRole = (
          card: AssociationCard,
          role: ActivitySymbolRole,
          ref: CardSymbolRef | null | undefined
        ): AssociationCard => {
          if (!ref) return setCardSymbolByRole(card, role, null);
          if (isNoteSymbolRef(ref) && ref.noteText) {
            return setCardNoteByRole(card, role, ref.noteText);
          }
          if (ref.symbolId) {
            return setCardSymbolByRole(card, role, ref.symbolId);
          }
          return setCardSymbolByRole(card, role, null);
        };

        const draggedRef: CardSymbolRef | null = draggedNoteText
          ? { kind: 'note', noteText: draggedNoteText, role: 'primary' }
          : draggedSymbol
            ? { symbolId: draggedSymbol.id, role: 'primary' }
            : null;

        if (!draggedRef) {
          skipNextDropAnimationRef.current = false;
          return;
        }

        if (
          event.over?.id === TRASH_DROPPABLE_ID ||
          dropData?.kind === 'trash'
        ) {
          const srcCards = slotEntries[srcSlotId] ?? [];
          const srcCard = srcCards.find((c) => c.id === srcCardId);
          if (!srcCard) {
            skipNextDropAnimationRef.current = false;
            return;
          }
          skipNextDropAnimationRef.current = true;
          setSlotEntries((prev) => ({
            ...prev,
            [srcSlotId]: (prev[srcSlotId] ?? []).map((c) =>
              c.id === srcCardId ? setCardSymbolByRole(c, srcRole, null) : c
            ),
          }));
          return;
        }

        if (!dropData || dropData.kind === 'client-pool') {
          skipNextDropAnimationRef.current = false;
          return;
        }

        const targetSlot = activeTemplate?.slots.find(
          (s) => s.id === dropData.slotId
        );
        if (!targetSlot) {
          skipNextDropAnimationRef.current = false;
          return;
        }

        if (dropData.kind === 'add-group') {
          skipNextDropAnimationRef.current = true;
          setSlotEntries((prev) => {
            const prevCards = prev[targetSlot.id] ?? [];
            const withoutSource = prevCards.map((c) =>
              c.id === srcCardId ? setCardSymbolByRole(c, srcRole, null) : c
            );
            const newCard: AssociationCard = {
              id: makeCardId(),
              symbols: [draggedRef],
              staffIds: [],
              clientIds: [],
            };
            return {
              ...prev,
              [targetSlot.id]: [...withoutSource, newCard],
            };
          });
          setJumpToLastPageSignal((n) => n + 1);
          return;
        }

        const targetCardId = dropData.cardId;
        const targetRole: ActivitySymbolRole =
          dropData.kind === 'symbol-slot'
            ? dropData.symbolRole
            : targetSlot.slotType === 'activity' && targetSlot.allowAlternative
              ? srcRole
              : 'primary';

        if (
          dropData.slotId === srcSlotId &&
          targetCardId === srcCardId &&
          targetRole === srcRole
        ) {
          skipNextDropAnimationRef.current = false;
          return;
        }

        const currentCards = slotEntries[targetSlot.id] ?? [];
        const srcCard = currentCards.find((c) => c.id === srcCardId);
        const targetCard = currentCards.find((c) => c.id === targetCardId);
        if (!srcCard || !targetCard) {
          skipNextDropAnimationRef.current = false;
          return;
        }

        const targetExistingRef = targetCard.symbols.find(
          (s) => s.role === targetRole
        );

        skipNextDropAnimationRef.current = true;
        setSlotEntries((prev) => ({
          ...prev,
          [targetSlot.id]: (prev[targetSlot.id] ?? []).map((c) => {
            if (srcCardId === targetCardId && c.id === srcCardId) {
              const withSrcUpdated = applyCardRefByRole(
                c,
                srcRole,
                targetExistingRef
              );
              return applyCardRefByRole(withSrcUpdated, targetRole, draggedRef);
            }
            if (c.id === srcCardId) {
              return applyCardRefByRole(c, srcRole, targetExistingRef);
            }
            if (c.id === targetCardId) {
              return applyCardRefByRole(c, targetRole, draggedRef);
            }
            return c;
          }),
        }));
        return;
      }

      const person = activeData?.person;
      if (!person) {
        skipNextDropAnimationRef.current = false;
        return;
      }

      const commitPersonCardTransition = (
        slotId: string,
        sourceCardId: string | undefined,
        movedPerson: Person,
        computeNext: (prevCards: AssociationCard[]) => AssociationCard[]
      ) => {
        const currentCards = slotEntries[slotId] ?? [];
        const activeCards =
          exitingCardIds.size > 0
            ? currentCards.filter((c) => !exitingCardIds.has(c.id))
            : currentCards;
        const nextActiveCards = computeNext(activeCards);
        const sourceIdx = sourceCardId
          ? activeCards.findIndex((c) => c.id === sourceCardId)
          : -1;
        const sourceVanished =
          Boolean(sourceCardId) &&
          sourceIdx !== -1 &&
          !nextActiveCards.some((c) => c.id === sourceCardId);

        if (sourceVanished && sourceCardId) {
          const key = movedPerson.role === 'staff' ? 'staffIds' : 'clientIds';
          const emptiedSource: AssociationCard = {
            ...activeCards[sourceIdx],
            [key]: activeCards[sourceIdx][key].filter(
              (id) => id !== movedPerson.id
            ),
          };
          const nextWithPlaceholder = [
            ...nextActiveCards.slice(0, sourceIdx),
            emptiedSource,
            ...nextActiveCards.slice(sourceIdx),
          ];
          setSlotEntries((prev) => {
            const stillExiting = (prev[slotId] ?? []).filter(
              (c) => exitingCardIds.has(c.id) && c.id !== sourceCardId
            );
            return {
              ...prev,
              [slotId]: [...nextWithPlaceholder, ...stillExiting],
            };
          });
          scheduleCardExit(slotId, sourceCardId);
          return;
        }

        setSlotEntries((prev) => {
          const prevCards = prev[slotId] ?? [];
          const stillExiting =
            exitingCardIds.size > 0
              ? prevCards.filter((c) => exitingCardIds.has(c.id))
              : [];
          const prevActive =
            exitingCardIds.size > 0
              ? prevCards.filter((c) => !exitingCardIds.has(c.id))
              : prevCards;
          return {
            ...prev,
            [slotId]: [...computeNext(prevActive), ...stillExiting],
          };
        });
      };

      const isTrashDrop =
        event.over?.id === TRASH_DROPPABLE_ID || dropData?.kind === 'trash';
      const isClientReturnToPoolDrop =
        dropData?.kind === 'client-pool' && person.role === 'client';

      if (isTrashDrop || isClientReturnToPoolDrop) {
        if (!activeData.sourceSlotId || !activeData.sourceCardId) {
          skipNextDropAnimationRef.current = false;
          return;
        }
        const targetSlot = activeTemplate?.slots.find(
          (s) => s.id === activeData.sourceSlotId
        );
        if (!targetSlot) {
          skipNextDropAnimationRef.current = false;
          return;
        }
        skipNextDropAnimationRef.current = true;
        setDutyMetaBySlotId((prev) =>
          prev[targetSlot.id]?.autoFilled
            ? {
                ...prev,
                [targetSlot.id]: { ...prev[targetSlot.id], autoFilled: false },
              }
            : prev
        );
        commitPersonCardTransition(
          targetSlot.id,
          activeData.sourceCardId,
          person,
          (prevCards) =>
            removePersonFromCardInSlot(
              targetSlot,
              prevCards,
              activeData.sourceCardId!,
              person.id,
              person.role
            )
        );
        return;
      }

      if (
        !dropData ||
        dropData.kind === 'client-pool' ||
        dropData.kind === 'symbol-slot'
      ) {
        skipNextDropAnimationRef.current = false;
        return;
      }

      const targetSlot = activeTemplate?.slots.find(
        (s) => s.id === dropData.slotId
      );
      if (!targetSlot) {
        skipNextDropAnimationRef.current = false;
        return;
      }

      if (dropData.kind === 'add-group') {
        skipNextDropAnimationRef.current = true;
        setDutyMetaBySlotId((prev) =>
          prev[targetSlot.id]?.autoFilled
            ? {
                ...prev,
                [targetSlot.id]: { ...prev[targetSlot.id], autoFilled: false },
              }
            : prev
        );
        commitPersonCardTransition(
          targetSlot.id,
          activeData?.sourceCardId,
          person,
          (prevCards) =>
            assignPersonToNewCardInSlot(
              targetSlot,
              prevCards,
              person.id,
              person.role,
              makeCardId,
              activeData?.sourceCardId
            )
        );
        setJumpToLastPageSignal((n) => n + 1);
        return;
      }

      const currentCards = slotEntries[targetSlot.id] ?? [];
      const targetCard = currentCards.find(
        (c) => c.id === dropData.cardId && !exitingCardIds.has(c.id)
      );
      const personKey = person.role === 'staff' ? 'staffIds' : 'clientIds';
      const isSameCard = Boolean(
        activeData?.sourceCardId && activeData.sourceCardId === dropData.cardId
      );
      const isAlreadyInTargetFromPool = Boolean(
        !activeData?.sourceCardId &&
          targetCard &&
          targetCard[personKey].includes(person.id)
      );

      if (!targetCard || isSameCard || isAlreadyInTargetFromPool) {
        skipNextDropAnimationRef.current = false;
        return;
      }

      skipNextDropAnimationRef.current = true;
      setDutyMetaBySlotId((prev) =>
        prev[targetSlot.id]?.autoFilled
          ? {
              ...prev,
              [targetSlot.id]: { ...prev[targetSlot.id], autoFilled: false },
            }
          : prev
      );

      commitPersonCardTransition(
        targetSlot.id,
        activeData?.sourceCardId,
        person,
        (slotCards) =>
          person.role === 'staff'
            ? assignStaffToCardInSlot(
                targetSlot,
                slotCards,
                dropData.cardId,
                person.id,
                activeData?.sourceCardId
              )
            : assignClientToCardInSlot(
                targetSlot,
                slotCards,
                dropData.cardId,
                person.id,
                activeData?.sourceCardId
              )
      );
    },
    [
      activeTemplate,
      clearDragBodyState,
      exitingCardIds,
      scheduleCardExit,
      slotEntries,
    ]
  );

  const quickEnableActionsRef = useRef<{
    enableStaff: (
      staff: Person,
      targetSlot?: TemplateSlot,
      targetCardId?: string
    ) => void;
    enableClient: (
      client: Person,
      targetSlot?: TemplateSlot,
      targetCardId?: string
    ) => void;
  }>({
    enableStaff: () => {},
    enableClient: () => {},
  });

  const handleQuickEnableAndAssignStaff = useCallback(
    (staff: Person, targetSlot?: TemplateSlot, targetCardId?: string) => {
      quickEnableActionsRef.current.enableStaff(
        staff,
        targetSlot,
        targetCardId
      );
    },
    []
  );

  const handleQuickEnableAndAssignClient = useCallback(
    (client: Person, targetSlot?: TemplateSlot, targetCardId?: string) => {
      quickEnableActionsRef.current.enableClient(
        client,
        targetSlot,
        targetCardId
      );
    },
    []
  );

  const dndAccessibility = useMemo(() => {
    const isEn = i18n.language.startsWith('en');
    return {
      screenReaderInstructions: {
        draggable: isEn
          ? 'Press space bar to pick up an item. Use arrow keys to move, space bar to drop, or escape to cancel.'
          : 'Leertaste drücken, um das Element aufzunehmen. Pfeiltasten zum Verschieben, Leertaste zum Ablegen oder Escape zum Abbrechen.',
      },
      announcements: {
        onDragStart: () =>
          isEn ? 'Item picked up.' : 'Element aufgenommen.',
        onDragOver: ({ over }: { over: { id: string | number } | null }) =>
          over
            ? isEn
              ? 'Item is over a drop zone.'
              : 'Element befindet sich über einem Ablagefeld.'
            : isEn
              ? 'Item is no longer over a drop zone.'
              : 'Element befindet sich über keinem Ablagefeld.',
        onDragEnd: ({ over }: { over: { id: string | number } | null }) =>
          over
            ? isEn
              ? 'Item dropped.'
              : 'Element abgelegt.'
            : isEn
              ? 'Item returned to starting position.'
              : 'Element zur Ausgangsposition zurückgelegt.',
        onDragCancel: () =>
          isEn ? 'Drag cancelled.' : 'Verschieben abgebrochen.',
      },
    };
  }, [i18n.language]);

  if (!boot || !activeTemplate || !currentStep) {
    return (
      <div className="bg-magnet-dots flex h-dvh items-center justify-center text-[15px] font-medium text-[var(--ink-secondary)]">
        {t('common.loading')}
      </div>
    );
  }

  const stepTitle = (stepItem: (typeof steps)[number]): string => {
    switch (stepItem.kind) {
      case 'attendance_staff':
        return t('wizard.stepAttendanceStaffShort');
      case 'attendance_clients':
        return t('wizard.stepAttendanceClientsShort');
      case 'template':
        return t('wizard.stepTemplateShort');
      case 'special_appointments':
        return t('wizard.stepSpecialAppointmentsShort');
      case 'slot':
        return stepItem.slot.title;
      case 'review':
        return t('wizard.stepReviewShort');
    }
  };

  const registerUntouchedPrefilledCards = (
    tpl: Template,
    prevEntries: Record<string, AssociationCard[]>,
    nextEntries: Record<string, AssociationCard[]>
  ) => {
    for (const tplSlot of tpl.slots) {
      const prevIds = new Set(
        (prevEntries[tplSlot.id] ?? []).map((c) => c.id)
      );
      for (const card of nextEntries[tplSlot.id] ?? []) {
        const isNewCard = !prevIds.has(card.id);
        const wasSingleEmptyCard =
          (prevEntries[tplSlot.id]?.length ?? 0) === 1 &&
          prevEntries[tplSlot.id]?.[0]?.id === card.id &&
          !prefilledStaffByCardIdRef.current.has(card.id);
        if (
          (isNewCard || wasSingleEmptyCard) &&
          !hasNonDefaultSymbols(tplSlot, card) &&
          card.clientIds.length === 0 &&
          !card.label?.trim() &&
          card.staffIds.length <= 1
        ) {
          prefilledStaffByCardIdRef.current.set(card.id, [...card.staffIds]);
        }
      }
    }
  };

  const selectTemplate = (nextTpl: Template) => {
    setTemplateId(nextTpl.id);
    const nextEntries = ensureSlotEntriesForTemplate(
      nextTpl,
      slotEntries,
      presentStaffIds,
      makeCardId
    );
    registerUntouchedPrefilledCards(nextTpl, slotEntries, nextEntries);
    setSlotEntries(nextEntries);
  };

  const toggleTemplateExpanded = (tplId: string) => {
    setExpandedTemplateIds((prev) => {
      const next = new Set(prev);
      if (next.has(tplId)) {
        next.delete(tplId);
      } else {
        next.add(tplId);
      }
      return next;
    });
  };

  const handleSelectTemplateItem = (nextTpl: Template) => {
    selectTemplate(nextTpl);
    setExpandedTemplateIds(new Set([nextTpl.id]));
  };

  const toggleAttendance = (person: Person) => {
    if (person.role === 'client') {
      const nextClientIds = presentClientIds.includes(person.id)
        ? presentClientIds.filter((id) => id !== person.id)
        : [...presentClientIds, person.id];
      setPresentClientIds(nextClientIds);
      const nextAppts = syncRecurringAppointmentsForAttendance({
        rules: boot.recurringAppointments ?? [],
        dateStr: targetDate,
        presentClientIds: nextClientIds,
        existingCards: specialAppointments,
        dismissedRuleIds: dismissedRecurringRuleIdsRef.current,
        createCardId: makeCardId,
      });
      setSpecialAppointments(nextAppts);
      setSlotEntries((prev) =>
        pruneEndedClientsFromSlotEntries(activeTemplate, prev, nextAppts)
      );
    } else {
      const isNowPresent = !presentStaffIds.includes(person.id);
      const nextPresentStaffIds = allStaff
        .filter((p) =>
          p.id === person.id ? isNowPresent : presentStaffIds.includes(p.id)
        )
        .map((p) => p.id);

      setPresentStaffIds(nextPresentStaffIds);
      const nextEntries = syncSlotEntriesForStaffToggle(
        activeTemplate,
        slotEntries,
        person.id,
        isNowPresent,
        nextPresentStaffIds,
        makeCardId
      );
      if (isNowPresent) {
        registerUntouchedPrefilledCards(
          activeTemplate,
          slotEntries,
          nextEntries
        );
      }
      setSlotEntries(nextEntries);
    }
  };

  const enableStaffAndOptionallyAssign = (
    staff: Person,
    targetSlot?: TemplateSlot,
    targetCardId?: string
  ) => {
    const nextPresentStaffIds = Array.from(
      new Set([...presentStaffIds, staff.id])
    );
    setPresentStaffIds(nextPresentStaffIds);
    const synced = syncSlotEntriesForStaffToggle(
      activeTemplate,
      slotEntries,
      staff.id,
      true,
      nextPresentStaffIds,
      makeCardId
    );
    registerUntouchedPrefilledCards(activeTemplate, slotEntries, synced);
    if (targetSlot && targetCardId) {
      const cleanedTarget = (synced[targetSlot.id] ?? []).filter(
        (c) =>
          !(
            c.id !== targetCardId &&
            c.staffIds.length === 1 &&
            c.staffIds[0] === staff.id &&
            c.clientIds.length === 0 &&
            c.symbols.length === 0
          )
      );
      synced[targetSlot.id] = assignStaffToCardInSlot(
        targetSlot,
        cleanedTarget,
        targetCardId,
        staff.id
      );
    }
    setSlotEntries(synced);
  };

  const enableClientAndOptionallyAssign = (
    client: Person,
    targetSlot?: TemplateSlot,
    targetCardId?: string
  ) => {
    const nextClientIds = Array.from(
      new Set([...presentClientIds, client.id])
    );
    setPresentClientIds(nextClientIds);
    const nextAppts = syncRecurringAppointmentsForAttendance({
      rules: boot.recurringAppointments ?? [],
      dateStr: targetDate,
      presentClientIds: nextClientIds,
      existingCards: specialAppointments,
      dismissedRuleIds: dismissedRecurringRuleIdsRef.current,
      createCardId: makeCardId,
    });
    setSpecialAppointments(nextAppts);
    setSlotEntries((prev) => {
      const pruned = pruneEndedClientsFromSlotEntries(
        activeTemplate,
        prev,
        nextAppts
      );
      if (targetSlot && targetCardId) {
        return {
          ...pruned,
          [targetSlot.id]: assignClientToCardInSlot(
            targetSlot,
            pruned[targetSlot.id] ?? [],
            targetCardId,
            client.id
          ),
        };
      }
      return pruned;
    });
  };

  quickEnableActionsRef.current = {
    enableStaff: enableStaffAndOptionallyAssign,
    enableClient: enableClientAndOptionallyAssign,
  };

  const handleOneDayPersonCreated = (person: Person) => {
    setBoot((prev) =>
      prev ? { ...prev, people: [...prev.people, person] } : prev
    );
    const targetSlot = oneDayModalState?.slotId
      ? activeTemplate.slots.find((s) => s.id === oneDayModalState.slotId)
      : undefined;
    const targetCardId = oneDayModalState?.cardId;
    setOneDayModalState(null);

    if (person.role === 'staff') {
      enableStaffAndOptionallyAssign(person, targetSlot, targetCardId);
    } else {
      enableClientAndOptionallyAssign(person, targetSlot, targetCardId);
    }
  };

  const handleCreateRecurringFromModal = async (input: {
    clientIds: string[];
    symbolId: string;
    startTime: string;
    endTime?: string;
    endsDay: boolean;
    recurrenceType: RecurrenceType;
    weekdays: IsoWeekday[];
  }): Promise<RecurringAppointment[]> => {
    const createdList: RecurringAppointment[] = [];
    for (const clientId of input.clientIds) {
      const created = await createRecurringAppointment({
        clientId,
        symbolId: input.symbolId,
        startTime: input.startTime,
        endTime: input.endTime,
        endsDay: input.endsDay,
        recurrenceType: input.recurrenceType,
        weekdays: input.weekdays,
      });
      createdList.push(created);
    }
    setBoot((prev) =>
      prev
        ? {
            ...prev,
            recurringAppointments: [
              ...(prev.recurringAppointments ?? []),
              ...createdList,
            ],
          }
        : prev
    );
    return createdList;
  };

  const handleDeleteRecurringAppointment = async (
    appointmentId: string,
    recurringAppointmentId: string
  ): Promise<void> => {
    await deleteRecurringAppointment(recurringAppointmentId);
    setBoot((prev) =>
      prev
        ? {
            ...prev,
            recurringAppointments: (prev.recurringAppointments ?? []).filter(
              (r) => r.id !== recurringAppointmentId
            ),
          }
        : prev
    );
    handleChangeSpecialAppointments(
      specialAppointments.filter(
        (a) =>
          a.id !== appointmentId &&
          a.recurringAppointmentId !== recurringAppointmentId
      )
    );
  };

  const handleDutySuggest = async (
    slot: TemplateSlot,
    mode: DutyAutoAssignMode
  ) => {
    if (!slot.dutyId || !targetDate) return;
    setDutyBusyBySlotId((prev) => ({ ...prev, [slot.id]: mode }));
    try {
      const res = await autoAssignDuty(slot.dutyId, {
        date: targetDate,
        presentClientIds,
        mode,
      });
      setDutyLastAssignedByDutyId((prev) => ({
        ...prev,
        [slot.dutyId!]: res.lastAssignedByClientId,
      }));
      setDutyMetaBySlotId((prev) => ({
        ...prev,
        [slot.id]: {
          autoFilled: mode === 'longest_since',
          shortfall: res.shortfall,
        },
      }));
      setSlotEntries((prev) => {
        const curr = prev[slot.id] ?? [];
        const baseCard = curr[0] ?? {
          id: makeCardId(),
          symbols: slot.fixedSymbolId
            ? [{ symbolId: slot.fixedSymbolId, role: 'primary' as const }]
            : [],
          staffIds: [],
          clientIds: [],
        };
        return {
          ...prev,
          [slot.id]: [
            {
              ...baseCard,
              staffIds: [],
              clientIds: res.assignedClientIds,
            },
          ],
        };
      });
    } finally {
      setDutyBusyBySlotId((prev) => ({ ...prev, [slot.id]: null }));
    }
  };

  const removeCardFromSlot = (slotId: string, cardId: string) => {
    scheduleCardExit(slotId, cardId);
  };

  const handleChangeSpecialAppointments = (
    nextAppointments: AssociationCard[]
  ) => {
    const nextIds = new Set(nextAppointments.map((a) => a.id));
    for (const prevAppt of specialAppointments) {
      if (prevAppt.recurringAppointmentId && !nextIds.has(prevAppt.id)) {
        dismissedRecurringRuleIdsRef.current.add(
          prevAppt.recurringAppointmentId
        );
      }
    }
    setSpecialAppointments(nextAppointments);
    setSlotEntries((prev) =>
      pruneEndedClientsFromSlotEntries(activeTemplate, prev, nextAppointments)
    );
  };

  const openStepFromReview = (idx: number) => {
    setReturnToReview(true);
    setStepIndex(idx);
  };

  const handleSaveAndReturnToReview = async () => {
    if (boot.todayPlan !== null) {
      setSaving(true);
      try {
        const nextStatus = boot.todayPlan.status;
        const apptsToSave =
          nextStatus === 'published'
            ? cleanSpecialAppointmentsForPublish(
                specialAppointments,
                presentClientIds
              )
            : specialAppointments;
        const activeEntries = stripExitingCards(slotEntries);
        const entriesToSave =
          nextStatus === 'published'
            ? cleanSlotEntriesForPublish(
                activeTemplate,
                activeEntries,
                presentStaffIds,
                presentClientIds,
                apptsToSave
              )
            : activeEntries;

        const savedPlan = await saveDailyPlan(targetDate, {
          status: nextStatus,
          templateId: activeTemplate.id,
          presentClientIds,
          presentStaffIds,
          slotEntries: entriesToSave,
          specialAppointments: apptsToSave,
          confirmResetOverrides: true,
        });
        setBoot((prev) => (prev ? { ...prev, todayPlan: savedPlan } : prev));
        setBaselineSnapshot(
          serializeWizardState({
            templateId: activeTemplate.id,
            presentClientIds,
            presentStaffIds,
            slotEntries: activeEntries,
            specialAppointments,
          })
        );
        setReturnToReview(false);
        setStepIndex(reviewStepIndex);
      } finally {
        setSaving(false);
      }
      return;
    }

    setReturnToReview(false);
    setStepIndex(reviewStepIndex);
  };

  const handleNavigateAway = (target: string) => {
    const currentSnapshot = serializeWizardState({
      templateId: activeTemplate.id,
      presentClientIds,
      presentStaffIds,
      slotEntries,
      specialAppointments,
    });
    const hasUnsavedChanges =
      Boolean(baselineSnapshot) && currentSnapshot !== baselineSnapshot;
    if (!hasUnsavedChanges) {
      navigate(target);
      return;
    }
    setLeaveDiscardConfirmOpen(false);
    setPendingLeaveTarget(target);
  };

  const handleHomeClick = () => {
    handleNavigateAway('/admin');
  };

  const handleLeaveSave = async () => {
    if (leaveSaving) return;
    const target = pendingLeaveTarget ?? '/admin';
    setLeaveSaving(true);
    try {
      const saveStatus =
        boot.todayPlan?.status === 'published' ? 'published' : 'preplanned';
      const apptsToSave =
        saveStatus === 'published'
          ? cleanSpecialAppointmentsForPublish(
              specialAppointments,
              presentClientIds
            )
          : specialAppointments;
      const activeEntries = stripExitingCards(slotEntries);
      const entriesToSave =
        saveStatus === 'published'
          ? cleanSlotEntriesForPublish(
              activeTemplate,
              activeEntries,
              presentStaffIds,
              presentClientIds,
              apptsToSave
            )
          : activeEntries;

      await saveDailyPlan(targetDate, {
        status: saveStatus,
        templateId: activeTemplate.id,
        presentClientIds,
        presentStaffIds,
        slotEntries: entriesToSave,
        specialAppointments: apptsToSave,
        confirmResetOverrides: true,
      });
      setPendingLeaveTarget(null);
      navigate(target);
    } finally {
      setLeaveSaving(false);
    }
  };

  const handlePublish = async () => {
    setSaving(true);
    try {
      const cleanedAppointments = cleanSpecialAppointmentsForPublish(
        specialAppointments,
        presentClientIds
      );
      const cleanedEntries = cleanSlotEntriesForPublish(
        activeTemplate,
        stripExitingCards(slotEntries),
        presentStaffIds,
        presentClientIds,
        cleanedAppointments
      );

      await saveDailyPlan(targetDate, {
        status: 'published',
        templateId: activeTemplate.id,
        presentClientIds,
        presentStaffIds,
        slotEntries: cleanedEntries,
        specialAppointments: cleanedAppointments,
        confirmResetOverrides: true,
      });
      navigate('/admin');
    } finally {
      setSaving(false);
    }
  };

  const activePickerCard =
    pickerTarget && 'cardId' in pickerTarget
      ? (slotEntries[pickerTarget.slotId] ?? []).find(
          (c) => c.id === pickerTarget.cardId
        )
      : undefined;

  const activePickerSlot =
    pickerTarget && pickerTarget.mode !== 'appointment_draft'
      ? activeTemplate?.slots.find((s) => s.id === pickerTarget.slotId)
      : undefined;

  const isLastStep = safeStepIndex >= steps.length - 1;
  const isEditingFromReview = returnToReview && currentStep.kind !== 'review';

  const currentStepGuidance = (() => {
    let guidanceKey: string;
    let customNote: { label: string; text: string } | null = null;
    let customFlavor: string | null = null;

    switch (currentStep.kind) {
      case 'attendance_staff':
        guidanceKey = 'attendance_staff';
        break;
      case 'attendance_clients':
        guidanceKey = 'attendance_clients';
        break;
      case 'template':
        guidanceKey = 'template';
        break;
      case 'special_appointments':
        guidanceKey = 'special_appointments';
        break;
      case 'review':
        guidanceKey = 'review';
        break;
      case 'slot': {
        const slot = currentStep.slot;
        if (slot.slotType === 'activity') {
          const preferred = slot.allowAlternative
            ? 'slot_activity_alt'
            : 'slot_activity';
          const legacy = slot.allowAlternative
            ? 'slot_activity_group_alt'
            : 'slot_activity_group';
          guidanceKey = i18n.exists(`wizard.stepGuidance.${preferred}.flavor`)
            ? preferred
            : legacy;
        } else if (slot.slotType === 'info') {
          guidanceKey = i18n.exists('wizard.stepGuidance.slot_info.flavor')
            ? 'slot_info'
            : 'slot_simple_symbol';
        } else {
          guidanceKey = `slot_${slot.slotType}`;
        }
        const slotDuty = currentStep.slot.dutyId
          ? dutiesById.get(currentStep.slot.dutyId)
          : undefined;
        const resolvedHint = resolveSlotWizardHint(currentStep.slot, slotDuty);
        if (resolvedHint) {
          customFlavor = resolvedHint;
          const isFromSlot = Boolean(currentStep.slot.wizardHint?.trim());
          customNote = {
            label: t(
              isFromSlot
                ? 'wizard.infoModalCustomSlotNote'
                : 'wizard.infoModalCustomDutyNote'
            ),
            text: resolvedHint,
          };
        }
        break;
      }
    }

    const defaultFlavor = t(`wizard.stepGuidance.${guidanceKey}.flavor`);
    const rawHowItWorks = t(`wizard.stepGuidance.${guidanceKey}.howItWorks`, {
      returnObjects: true,
    });
    const rawHowItConnects = t(
      `wizard.stepGuidance.${guidanceKey}.howItConnects`,
      {
        returnObjects: true,
      }
    );

    return {
      flavorText: customFlavor ?? defaultFlavor,
      customNote,
      howItWorks: Array.isArray(rawHowItWorks)
        ? rawHowItWorks.filter((x): x is string => typeof x === 'string')
        : [],
      howItConnects: Array.isArray(rawHowItConnects)
        ? rawHowItConnects.filter((x): x is string => typeof x === 'string')
        : [],
    };
  })();

  return (
    <div className="bg-magnet-dots flex h-dvh flex-col overflow-hidden">
      {/* Pinned L2 Paper Top Header (#FFFDF8) */}
      <header className="relative z-30 min-h-16 shrink-0 border-b border-[var(--border-hairline)] bg-[#FFFDF8]">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-2.5 px-4 py-1.5 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleHomeClick}
              aria-label={t('common.backToHome')}
              title={t('common.backToHome')}
              iconLeft={<Home className="h-5 w-5" aria-hidden="true" />}
              className="h-11 w-11 shrink-0 !px-0"
            />

            <span
              className="hidden h-6 w-px bg-[var(--border-hairline)] sm:inline-block"
              aria-hidden="true"
            />

            {/* Leading IBM Plex Mono Time Badge for timed slots */}
            {currentStep.kind === 'slot' && currentStep.slot.startTime && (
              <span className="font-mono tabular-nums inline-flex shrink-0 items-center gap-1.5 rounded-[9px] border border-[var(--accent-honey-border)] bg-[var(--accent-honey-soft)] px-2.5 py-1 text-[13px] font-semibold text-[var(--accent-honey-deep)]">
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {currentStep.slot.startTime}
                  {currentStep.slot.endTime
                    ? `–${currentStep.slot.endTime}`
                    : ''}
                </span>
              </span>
            )}

            {/* Fraunces Step Title */}
            <h1 className="font-display min-w-0 line-clamp-2 py-0.5 text-[17px] font-semibold leading-tight tracking-[-0.015em] text-[var(--ink-primary)] sm:text-[21px]">
              {stepTitle(currentStep)}
            </h1>

            <span className="font-mono tabular-nums hidden text-[12px] font-medium text-[var(--ink-muted)] lg:inline">
              · {formatLocalizedDate(targetDate, i18n.language)}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Step-Switcher Dropdown */}
            <div ref={stepMenuRef} className="relative">
              <Button
                variant="secondary"
                size="sm"
                aria-haspopup="menu"
                aria-expanded={stepMenuOpen}
                aria-label={t('wizard.stepMenuLabel')}
                onClick={() => setStepMenuOpen((v) => !v)}
                className="min-h-[44px]"
                iconRight={
                  <ChevronDown
                    className={`h-4 w-4 transition-transform duration-150 ${
                      stepMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                }
              >
                <span className="font-mono tabular-nums sm:hidden">
                  {safeStepIndex + 1}/{steps.length}
                </span>
                <span className="hidden sm:inline">
                  {t('wizard.stepCounter', {
                    current: safeStepIndex + 1,
                    total: steps.length,
                  })}
                </span>
              </Button>

              {stepMenuOpen && (
                <div
                  role="menu"
                  aria-label={t('wizard.stepMenuLabel')}
                  className="absolute top-full right-0 z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-[18px] border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-card)] shadow-[var(--shadow-modal)]"
                >
                  <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-card-sub)] px-4 py-2.5 text-[11px] font-extrabold uppercase tracking-[0.09em] text-[var(--ink-muted)]">
                    {t('wizard.stepMenuHeading')}
                  </div>
                  <AlwaysVisibleScrollArea viewportClassName="max-h-[min(65vh,400px)] py-1">
                    {steps.map((stepItem, idx) => {
                      const isActive = idx === safeStepIndex;
                      const configured =
                        (stepItem.kind === 'slot' &&
                          isSlotConfigured(
                            stepItem.slot,
                            slotEntries[stepItem.slot.id] ?? []
                          )) ||
                        (stepItem.kind === 'special_appointments' &&
                          specialAppointments.length > 0);

                      return (
                        <button
                          key={stepItem.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            if (stepItem.kind === 'review') {
                              setReturnToReview(false);
                            }
                            setStepIndex(idx);
                            setStepMenuOpen(false);
                          }}
                          className={[
                            'flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left text-[14px] transition-colors',
                            isActive
                              ? 'bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol-deep)]'
                              : 'text-[var(--ink-primary)] hover:bg-[var(--bg-card-sub)]',
                          ].join(' ')}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={[
                                'font-mono tabular-nums inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11.5px] font-bold',
                                isActive
                                  ? 'bg-[var(--brand-petrol)] text-[#FFFDF8]'
                                  : configured
                                    ? 'bg-[var(--sem-success-soft)] text-[var(--sem-success)]'
                                    : 'bg-[var(--bg-well)] text-[var(--ink-secondary)]',
                              ].join(' ')}
                            >
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate font-bold">
                                {stepTitle(stepItem)}
                              </div>
                              {stepItem.kind === 'slot' &&
                                stepItem.slot.startTime && (
                                  <div className="font-mono tabular-nums text-[11.5px] font-semibold text-[var(--ink-muted)]">
                                    {stepItem.slot.startTime}
                                    {stepItem.slot.endTime
                                      ? `–${stepItem.slot.endTime}`
                                      : ''}
                                  </div>
                                )}
                            </div>
                          </div>
                          {isActive ? (
                            <span className="shrink-0 rounded-[7px] bg-[#FFFDF8] px-2 py-0.5 text-[11px] font-bold text-[var(--brand-petrol)]">
                              {t('wizard.currentStepBadge')}
                            </span>
                          ) : configured ? (
                            <Check
                              className="h-4 w-4 shrink-0 stroke-[2.8] text-[var(--sem-success)]"
                              aria-hidden="true"
                            />
                          ) : null}
                        </button>
                      );
                    })}
                  </AlwaysVisibleScrollArea>
                </div>
              )}
            </div>

            {/* Quick-Save Button during mid-day edits */}
            {currentStep.kind !== 'review' &&
              boot.todayPlan?.status === 'published' &&
              !returnToReview && (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={saving}
                  loading={saving}
                  iconLeft={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                  className="min-h-[44px]"
                  onClick={() => void handlePublish()}
                >
                  <span className="hidden sm:inline">
                    {t('wizard.publishQuick')}
                  </span>
                  <span className="sm:hidden">{t('common.save')}</span>
                </Button>
              )}
          </div>
        </div>
      </header>

      {/* Pinned Single-Line #FAF5EB Info Strip directly below Top Header */}
      <WizardStepInfoBar
        key={currentStep.id}
        stepTitle={stepTitle(currentStep)}
        flavorText={currentStepGuidance.flavorText}
        customNote={currentStepGuidance.customNote}
        howItWorks={currentStepGuidance.howItWorks}
        howItConnects={currentStepGuidance.howItConnects}
      />

      {/* Main Step Workspace */}
      {activeSlotIsActivity && activeSlot ? (
        /* Activity DnD Step */
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DndContext
            sensors={sensors}
            accessibility={dndAccessibility}
            collisionDetection={trashAwareCollisionDetection}
            measuring={DND_MEASURING_CONFIG}
            autoScroll={false}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
          >
            <ActivityPinboardStep
              slot={activeSlot}
              cards={activeSlotCards}
              exitingCardIds={exitingCardIds}
              presentStaff={presentStaff}
              presentClients={presentClients}
              slotPresentClients={slotPresentClients}
              staffMap={staffMap}
              clientMap={clientMap}
              extraStaffForPopover={extraStaffForPopover}
              extraClientsForPopover={extraClientsForPopover}
              symbolsById={symbolsById}
              partialAppointmentsByClientId={partialAppointmentsByClientId}
              activityClientApptMetaById={activityClientApptMetaById}
              currentSlotAssignedClientSet={currentSlotAssignedClientSet}
              unassignedStaffCount={(() => {
                const assignedSet = new Set<string>();
                for (const c of activeSlotCards) {
                  for (const sid of c.staffIds) assignedSet.add(sid);
                }
                return presentStaff.filter((p) => !assignedSet.has(p.id)).length;
              })()}
              jumpToLastPageSignal={jumpToLastPageSignal}
              onBlockedClientClick={handleBlockedClientClick}
              onPickPrimarySymbol={handlePickPrimarySymbol}
              onPickAlternativeSymbol={handlePickAlternativeSymbol}
              onClearAlternative={handleClearAlternative}
              onAssignStaff={handleAssignStaff}
              onQuickEnableAndAssignStaff={handleQuickEnableAndAssignStaff}
              onQuickEnableAndAssignClient={handleQuickEnableAndAssignClient}
              onOpenOneDayStaff={handleOpenOneDayStaff}
              onOpenOneDayClient={handleOpenOneDayClient}
              onUpdateCard={updateCard}
              onRequestRemoveCard={requestRemoveCardFromSlot}
              onAddCardToSlot={addCardToSlot}
            />

            <TrashDropZone />

            <WizardDragOverlay
              isDutySlot={false}
              longestSinceClientIds={longestSinceClientIds}
              skipNextDropAnimationRef={skipNextDropAnimationRef}
            />
          </DndContext>
        </div>
      ) : currentStep.kind === 'slot' &&
        currentStep.slot.slotType === 'duty' &&
        slotAcceptsPeople(currentStep.slot.slotType) ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DndContext
            sensors={sensors}
            accessibility={dndAccessibility}
            collisionDetection={trashAwareCollisionDetection}
            measuring={DND_MEASURING_CONFIG}
            autoScroll={DND_AUTO_SCROLL_CONFIG}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
          >
            <DutyStepWorkspace
              slot={currentStep.slot}
              duty={activeDuty}
              card={
                (slotEntries[currentStep.slot.id] ?? [])[0] ?? {
                  id: `card-${currentStep.slot.id}-1`,
                  symbols: [],
                  staffIds: [],
                  clientIds: [],
                }
              }
              symbolsById={symbolsById}
              dutySortedClients={dutySortedClients}
              dutyLongestSinceClients={dutyLongestSinceClients}
              dutyRemainingClients={dutyRemainingClients}
              longestSinceClientIds={longestSinceClientIds}
              excludedSet={dutyExcludedSet}
              lastAssignedByClientId={dutyLastAssignedMap}
              shortfall={Boolean(
                dutyMetaBySlotId[currentStep.slot.id]?.shortfall
              )}
              onUpdateCard={(next) => {
                const slot = currentStep.slot;
                setDutyMetaBySlotId((prev) =>
                  prev[slot.id]?.autoFilled
                    ? {
                        ...prev,
                        [slot.id]: {
                          ...prev[slot.id],
                          autoFilled: false,
                        },
                      }
                    : prev
                );
                setSlotEntries((prev) => ({
                  ...prev,
                  [slot.id]: [next],
                }));
              }}
            />

            <TrashDropZone />

            <WizardDragOverlay
              isDutySlot={true}
              longestSinceClientIds={longestSinceClientIds}
              skipNextDropAnimationRef={skipNextDropAnimationRef}
            />
          </DndContext>
        </div>
      ) : (
        <div
          ref={scrollContainerRef}
          className="pe-scroll flex min-h-0 flex-1 flex-col overscroll-y-contain"
        >
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
            {currentStep.kind === 'template' && (
              <TemplateSelectionStep
                templates={boot.templates}
                activeTemplateId={activeTemplate.id}
                expandedTemplateIds={expandedTemplateIds}
                symbolsById={symbolsById}
                dutiesById={dutiesById}
                onSelectTemplate={handleSelectTemplateItem}
                onToggleExpanded={toggleTemplateExpanded}
              />
            )}

            {(currentStep.kind === 'attendance_staff' ||
              currentStep.kind === 'attendance_clients') && (
              <AttendanceStepSection
                role={
                  currentStep.kind === 'attendance_staff' ? 'staff' : 'client'
                }
                allPeople={
                  currentStep.kind === 'attendance_staff' ? allStaff : allClients
                }
                presentPersonIds={
                  currentStep.kind === 'attendance_staff'
                    ? presentStaffIds
                    : presentClientIds
                }
                targetDate={targetDate}
                onToggleAttendance={toggleAttendance}
                onOpenAdjacentModal={() =>
                  setAddPeopleModalRole(
                    currentStep.kind === 'attendance_staff' ? 'staff' : 'client'
                  )
                }
                onOpenOneDayModal={() =>
                  setOneDayModalState({
                    role:
                      currentStep.kind === 'attendance_staff'
                        ? 'staff'
                        : 'client',
                  })
                }
                onNavigateManage={() =>
                  handleNavigateAway(
                    currentStep.kind === 'attendance_staff'
                      ? '/admin/staff'
                      : '/admin/clients'
                  )
                }
              />
            )}

            {currentStep.kind === 'special_appointments' && (
              <SpecialAppointmentsStep
                appointments={specialAppointments}
                draftSymbolId={appointmentDraftSymbolId}
                draftNoteText={appointmentDraftNoteText}
                onSetDraftSymbolId={setAppointmentDraftSymbolId}
                onSetDraftNoteText={setAppointmentDraftNoteText}
                onOpenSymbolPicker={() =>
                  setPickerTarget({ mode: 'appointment_draft' })
                }
                onEditDraftNote={() => {
                  if (appointmentDraftNoteText) {
                    setEditingNoteTarget({
                      mode: 'appointment_draft',
                      initialText: appointmentDraftNoteText,
                    });
                  }
                }}
                isSymbolPickerOpen={pickerTarget?.mode === 'appointment_draft'}
                presentClients={presentClients}
                allClientsById={allClientsById}
                chronologySlots={chronologySlots}
                symbolsById={symbolsById}
                targetDate={targetDate}
                onCreateRecurring={handleCreateRecurringFromModal}
                onDeleteRecurring={handleDeleteRecurringAppointment}
                onChangeAppointments={handleChangeSpecialAppointments}
              />
            )}

            {currentStep.kind === 'slot' &&
              (() => {
                const slot = currentStep.slot;
                const cards = activeSlotCards;
                const singleCard = cards[0] ?? {
                  id: `${slot.slotType}-${slot.id}`,
                  symbols: slot.fixedSymbolId
                    ? [{ symbolId: slot.fixedSymbolId, role: 'primary' as const }]
                    : [],
                  staffIds: [],
                  clientIds: [],
                };

                if (slot.slotType === 'meal') {
                  return (
                    <MealSlotEditor
                      slot={slot}
                      card={singleCard}
                      symbolsById={symbolsById}
                      onAddFood={() =>
                        setPickerTarget({
                          mode: 'meal_add_food',
                          slotId: slot.id,
                          cardId: singleCard.id,
                        })
                      }
                      onReplaceFood={(foodIndex) => {
                        const foodRefs = singleCard.symbols.filter(
                          (s) => s.role === 'food'
                        );
                        const targetRef = foodRefs[foodIndex];
                        if (isNoteSymbolRef(targetRef) && targetRef?.noteText) {
                          setEditingNoteTarget({
                            mode: 'meal_replace_food',
                            slotId: slot.id,
                            cardId: singleCard.id,
                            foodIndex,
                            initialText: targetRef.noteText,
                          });
                          return;
                        }
                        setPickerTarget({
                          mode: 'meal_replace_food',
                          slotId: slot.id,
                          cardId: singleCard.id,
                          foodIndex,
                        });
                      }}
                      onUpdateCard={(next) =>
                        setSlotEntries((prev) => ({
                          ...prev,
                          [slot.id]: [next],
                        }))
                      }
                    />
                  );
                }

                if (slot.slotType === 'info') {
                  return (
                    <InfoSlotEditor
                      slot={slot}
                      card={singleCard}
                      symbolsById={symbolsById}
                      onPickSymbol={() =>
                        handlePickPrimarySymbol(slot.id, singleCard.id)
                      }
                      onUpdateCard={(next) =>
                        setSlotEntries((prev) => ({
                          ...prev,
                          [slot.id]: [next],
                        }))
                      }
                    />
                  );
                }

                if (slot.slotType === 'duty' && slotAcceptsPeople(slot.slotType)) {
                  return (
                    <DndContext
                      sensors={sensors}
                      accessibility={dndAccessibility}
                      collisionDetection={trashAwareCollisionDetection}
                      measuring={DND_MEASURING_CONFIG}
                      autoScroll={DND_AUTO_SCROLL_CONFIG}
                      onDragStart={handleDragStart}
                      onDragEnd={handleDragEnd}
                      onDragCancel={handleDragCancel}
                    >
                      <DutyStepWorkspace
                        slot={slot}
                        duty={activeDuty}
                        card={singleCard}
                        symbolsById={symbolsById}
                        dutySortedClients={dutySortedClients}
                        dutyLongestSinceClients={dutyLongestSinceClients}
                        dutyRemainingClients={dutyRemainingClients}
                        longestSinceClientIds={longestSinceClientIds}
                        excludedSet={dutyExcludedSet}
                        lastAssignedByClientId={dutyLastAssignedMap}
                        shortfall={Boolean(dutyMetaBySlotId[slot.id]?.shortfall)}
                        onUpdateCard={(next) => {
                          setDutyMetaBySlotId((prev) =>
                            prev[slot.id]?.autoFilled
                              ? {
                                  ...prev,
                                  [slot.id]: {
                                    ...prev[slot.id],
                                    autoFilled: false,
                                  },
                                }
                              : prev
                          );
                          setSlotEntries((prev) => ({
                            ...prev,
                            [slot.id]: [next],
                          }));
                        }}
                      />

                      <TrashDropZone />

                      <WizardDragOverlay
                        isDutySlot={true}
                        longestSinceClientIds={longestSinceClientIds}
                        skipNextDropAnimationRef={skipNextDropAnimationRef}
                      />
                    </DndContext>
                  );
                }

                return null;
              })()}

            {currentStep.kind === 'review' && (
              <ReviewStepSection
                activeTemplate={activeTemplate}
                steps={steps}
                presentStaff={presentStaff}
                presentClients={presentClients}
                presentClientIds={presentClientIds}
                staffMap={staffMap}
                clientMap={clientMap}
                symbolsById={symbolsById}
                dutiesById={dutiesById}
                slotEntries={slotEntries}
                specialAppointments={specialAppointments}
                onOpenStepFromReview={openStepFromReview}
              />
            )}
          </main>
        </div>
      )}

      {/* Pinned #FFFDF8 Bottom Navigation Bar */}
      <footer className="relative z-30 shrink-0 border-t border-[var(--border-hairline)] bg-[#FFFDF8] px-4 py-2.5 sm:px-6">
        {(() => {
          const dutyFooterSlot =
            currentStep.kind === 'slot' && currentStep.slot.slotType === 'duty'
              ? currentStep.slot
              : null;
          const dutyFooterCard = dutyFooterSlot
            ? (slotEntries[dutyFooterSlot.id] ?? [])[0]
            : undefined;
          const dutyBusy = dutyFooterSlot
            ? (dutyBusyBySlotId[dutyFooterSlot.id] ?? null)
            : null;
          const dueSelected =
            Boolean(dutyFooterCard) &&
            longestSinceClientIds.size > 0 &&
            dutyFooterCard!.clientIds.length === longestSinceClientIds.size &&
            dutyFooterCard!.clientIds.every((id) => longestSinceClientIds.has(id));

          const dutyActionButtons = dutyFooterSlot ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={dutyBusy !== null}
                loading={dutyBusy === 'longest_since'}
                iconLeft={
                  dueSelected ? (
                    <Check className="h-4 w-4 text-[#0A5C5F]" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-4 w-4 text-[var(--role-due)]" aria-hidden="true" />
                  )
                }
                onClick={() => void handleDutySuggest(dutyFooterSlot, 'longest_since')}
                className={
                  dueSelected
                    ? '!border-[#0F7B7F] !bg-[#E6F5F5] !text-[#0A5C5F]'
                    : ''
                }
              >
                Fällig vorschlagen
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={dutyBusy !== null}
                loading={dutyBusy === 'random'}
                iconLeft={<Shuffle className="h-4 w-4" aria-hidden="true" />}
                onClick={() => void handleDutySuggest(dutyFooterSlot, 'random')}
              >
                {t('wizard.dutyRandomBtn')}
              </Button>
              <span
                aria-hidden="true"
                className="mx-1 hidden h-6 w-px bg-[var(--border-hairline)] sm:inline-block"
              />
            </div>
          ) : null;

          return (
            <div
              className={[
                'mx-auto flex max-w-7xl flex-wrap items-center gap-3',
                isEditingFromReview && !dutyActionButtons
                  ? 'justify-center'
                  : 'justify-between',
              ].join(' ')}
            >
              {isEditingFromReview ? (
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  {dutyActionButtons}
                  <Button
                    variant="primary"
                    disabled={saving}
                    loading={saving}
                    iconLeft={<Check className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => void handleSaveAndReturnToReview()}
                  >
                    {saving ? t('wizard.saving') : t('wizard.saveAndReturnToOverview')}
                  </Button>
                </div>
              ) : (
                <>
                  {safeStepIndex > 0 ? (
                    <Button
                      variant="secondary"
                      iconLeft={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => setStepIndex(safeStepIndex - 1)}
                    >
                      {t('common.back')}
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      iconLeft={<Home className="h-4 w-4" aria-hidden="true" />}
                      onClick={handleHomeClick}
                    >
                      {t('common.backToHome')}
                    </Button>
                  )}

                  {!isLastStep ? (
                    <div className="ml-auto flex flex-wrap items-center gap-2">
                      {dutyActionButtons}
                      <Button
                        variant="primary"
                        iconRight={
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        }
                        onClick={() => setStepIndex(safeStepIndex + 1)}
                      >
                        {t('common.next')}
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2.5">
                      {boot.displays.length > 0 && (
                        <Button
                          variant="secondary"
                          iconLeft={<Eye className="h-4 w-4" aria-hidden="true" />}
                          onClick={() => setPreviewOpen(true)}
                        >
                          {t('wizard.displayPreviewBtn')}
                        </Button>
                      )}
                      <Button
                        variant="warm"
                        size="lg"
                        disabled={saving}
                        loading={saving}
                        iconLeft={<Send className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => void handlePublish()}
                      >
                        {saving ? t('wizard.saving') : 'Auf alle Displays ausspielen'}
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })()}
      </footer>

      {/* SymbolPickerModal — passes BOTH onSelect AND onSelectNote for all targets including SpecialAppointmentModal */}
      {pickerTarget &&
        (pickerTarget.mode === 'appointment_draft' || activePickerCard) && (
          <SymbolPickerModal
            symbols={boot.symbols}
            libraries={boot.libraries}
            templateId={activeTemplate.id}
            slotId={
              pickerTarget.mode === 'appointment_draft'
                ? SPECIAL_APPOINTMENTS_SLOT_KEY
                : pickerTarget.slotId
            }
            slotType={
              pickerTarget.mode === 'appointment_draft'
                ? undefined
                : activePickerSlot?.slotType
            }
            planDate={targetDate}
            usageStats={boot.symbolUsage}
            initialCategory={
              pickerTarget.mode === 'appointment_draft'
                ? (activeTemplate.specialAppointmentsPickerCategory ?? null)
                : pickerTarget.mode === 'assoc_alternative'
                  ? (activePickerSlot?.alternativePickerCategory ?? null)
                  : pickerTarget.mode === 'meal_add_food' ||
                      pickerTarget.mode === 'meal_replace_food'
                    ? activePickerSlot
                      ? activePickerSlot.pickerCategory
                      : 'food'
                    : (activePickerSlot?.pickerCategory ?? null)
            }
            selectedSymbolId={
              pickerTarget.mode === 'appointment_draft'
                ? (appointmentDraftSymbolId ?? undefined)
                : pickerTarget.mode === 'assoc_primary'
                  ? activePickerCard?.symbols.find((s) => s.role === 'primary')
                      ?.symbolId
                  : pickerTarget.mode === 'assoc_alternative'
                    ? activePickerCard?.symbols.find(
                        (s) => s.role === 'alternative'
                      )?.symbolId
                    : undefined
            }
            onSymbolCreated={(createdSym) => {
              setBoot((prev) =>
                prev ? { ...prev, symbols: [...prev.symbols, createdSym] } : prev
              );
            }}
            onUsageRecorded={(nextStats) => {
              setBoot((prev) =>
                prev ? { ...prev, symbolUsage: nextStats } : prev
              );
            }}
            onSelect={(sym) => {
              setBoot((prev) =>
                prev && !prev.symbols.some((s) => s.id === sym.id)
                  ? { ...prev, symbols: [...prev.symbols, sym] }
                  : prev
              );
              if (pickerTarget.mode === 'appointment_draft') {
                setAppointmentDraftSymbolId(sym.id);
                setAppointmentDraftNoteText(null);
                setPickerTarget(null);
                return;
              }
              if (!activePickerCard) {
                setPickerTarget(null);
                return;
              }
              if (pickerTarget.mode === 'assoc_primary') {
                updateCard(
                  pickerTarget.slotId,
                  setCardSymbolByRole(activePickerCard, 'primary', sym.id)
                );
              } else if (pickerTarget.mode === 'assoc_alternative') {
                updateCard(
                  pickerTarget.slotId,
                  setCardSymbolByRole(activePickerCard, 'alternative', sym.id)
                );
              } else if (pickerTarget.mode === 'meal_add_food') {
                updateCard(pickerTarget.slotId, {
                  ...activePickerCard,
                  symbols: [
                    ...activePickerCard.symbols,
                    { symbolId: sym.id, role: 'food' },
                  ],
                  staffIds: [],
                  clientIds: [],
                });
              } else {
                let seen = -1;
                const nextSymbols = activePickerCard.symbols.map((ref) => {
                  if (ref.role !== 'food') return ref;
                  seen += 1;
                  if (seen !== pickerTarget.foodIndex) return ref;
                  return { symbolId: sym.id, role: 'food' as const };
                });
                updateCard(pickerTarget.slotId, {
                  ...activePickerCard,
                  symbols: nextSymbols,
                  staffIds: [],
                  clientIds: [],
                });
              }
              setPickerTarget(null);
            }}
            onSelectNote={(noteText) => {
              if (pickerTarget.mode === 'appointment_draft') {
                setAppointmentDraftSymbolId(null);
                setAppointmentDraftNoteText(noteText);
                setPickerTarget(null);
                return;
              }
              if (!activePickerCard) {
                setPickerTarget(null);
                return;
              }
              if (pickerTarget.mode === 'assoc_primary') {
                updateCard(
                  pickerTarget.slotId,
                  setCardNoteByRole(activePickerCard, 'primary', noteText)
                );
              } else if (pickerTarget.mode === 'assoc_alternative') {
                updateCard(
                  pickerTarget.slotId,
                  setCardNoteByRole(activePickerCard, 'alternative', noteText)
                );
              } else if (pickerTarget.mode === 'meal_add_food') {
                updateCard(pickerTarget.slotId, {
                  ...activePickerCard,
                  symbols: [
                    ...activePickerCard.symbols,
                    { kind: 'note', noteText, role: 'food' },
                  ],
                  staffIds: [],
                  clientIds: [],
                });
              } else {
                let seen = -1;
                const nextSymbols = activePickerCard.symbols.map((ref) => {
                  if (ref.role !== 'food') return ref;
                  seen += 1;
                  if (seen !== pickerTarget.foodIndex) return ref;
                  return {
                    kind: 'note' as const,
                    noteText,
                    role: 'food' as const,
                  };
                });
                updateCard(pickerTarget.slotId, {
                  ...activePickerCard,
                  symbols: nextSymbols,
                  staffIds: [],
                  clientIds: [],
                });
              }
              setPickerTarget(null);
            }}
            onClose={() => setPickerTarget(null)}
          />
        )}

      {editingNoteTarget && (
        <NoteCardModal
          open={Boolean(editingNoteTarget)}
          mode="edit"
          initialText={editingNoteTarget.initialText}
          onConfirm={(nextText) => {
            if (editingNoteTarget.mode === 'appointment_draft') {
              setAppointmentDraftSymbolId(null);
              setAppointmentDraftNoteText(nextText);
              setEditingNoteTarget(null);
              return;
            }
            const targetCard = (
              slotEntries[editingNoteTarget.slotId] ?? []
            ).find((c) => c.id === editingNoteTarget.cardId);
            if (targetCard) {
              if (editingNoteTarget.mode === 'assoc_primary') {
                updateCard(
                  editingNoteTarget.slotId,
                  setCardNoteByRole(targetCard, 'primary', nextText)
                );
              } else if (editingNoteTarget.mode === 'assoc_alternative') {
                updateCard(
                  editingNoteTarget.slotId,
                  setCardNoteByRole(targetCard, 'alternative', nextText)
                );
              } else {
                let seen = -1;
                const nextSymbols = targetCard.symbols.map((ref) => {
                  if (ref.role !== 'food') return ref;
                  seen += 1;
                  if (seen !== editingNoteTarget.foodIndex) return ref;
                  return {
                    kind: 'note' as const,
                    noteText: nextText,
                    role: 'food' as const,
                  };
                });
                updateCard(editingNoteTarget.slotId, {
                  ...targetCard,
                  symbols: nextSymbols,
                  staffIds: [],
                  clientIds: [],
                });
              }
            }
            setEditingNoteTarget(null);
          }}
          onReplaceWithSymbol={() => {
            const current = editingNoteTarget;
            setEditingNoteTarget(null);
            if (current.mode === 'appointment_draft') {
              setPickerTarget({ mode: 'appointment_draft' });
            } else if (current.mode === 'assoc_primary') {
              setPickerTarget({
                mode: 'assoc_primary',
                slotId: current.slotId,
                cardId: current.cardId,
              });
            } else if (current.mode === 'assoc_alternative') {
              setPickerTarget({
                mode: 'assoc_alternative',
                slotId: current.slotId,
                cardId: current.cardId,
              });
            } else {
              setPickerTarget({
                mode: 'meal_replace_food',
                slotId: current.slotId,
                cardId: current.cardId,
                foodIndex: current.foodIndex,
              });
            }
          }}
          onRemove={() => {
            if (editingNoteTarget.mode === 'appointment_draft') {
              setAppointmentDraftNoteText(null);
              setEditingNoteTarget(null);
              return;
            }
            const targetCard = (
              slotEntries[editingNoteTarget.slotId] ?? []
            ).find((c) => c.id === editingNoteTarget.cardId);
            if (targetCard) {
              if (editingNoteTarget.mode === 'assoc_primary') {
                updateCard(
                  editingNoteTarget.slotId,
                  setCardNoteByRole(targetCard, 'primary', null)
                );
              } else if (editingNoteTarget.mode === 'assoc_alternative') {
                updateCard(
                  editingNoteTarget.slotId,
                  setCardNoteByRole(targetCard, 'alternative', null)
                );
              } else {
                let seen = -1;
                const nextSymbols = targetCard.symbols.filter((ref) => {
                  if (ref.role !== 'food') return true;
                  seen += 1;
                  return seen !== editingNoteTarget.foodIndex;
                });
                updateCard(editingNoteTarget.slotId, {
                  ...targetCard,
                  symbols: nextSymbols,
                  staffIds: [],
                  clientIds: [],
                });
              }
            }
            setEditingNoteTarget(null);
          }}
          onClose={() => setEditingNoteTarget(null)}
        />
      )}

      {previewOpen &&
        (() => {
          const cleanedAppointments = cleanSpecialAppointmentsForPublish(
            specialAppointments,
            presentClientIds
          );
          const cleanedEntries = cleanSlotEntriesForPublish(
            activeTemplate,
            slotEntries,
            presentStaffIds,
            presentClientIds,
            cleanedAppointments
          );
          return (
            <DisplayPreviewModal
              date={targetDate}
              displays={boot.displays}
              draftPlan={{
                status: 'published',
                templateId: activeTemplate.id,
                presentClientIds,
                presentStaffIds,
                slotEntries: cleanedEntries,
                specialAppointments: cleanedAppointments,
              }}
              onClose={() => setPreviewOpen(false)}
            />
          );
        })()}

      {/* Blocking Appointment Explainer Modal */}
      {blockingApptNotice &&
        (() => {
          const { client, appointment } = blockingApptNotice;
          const firstRef = appointment.symbols[0];
          const symId = firstRef?.symbolId;
          const sym = symId ? symbolsById.get(symId) : undefined;
          const noteText = isNoteSymbolRef(firstRef)
            ? firstRef?.noteText
            : undefined;
          const activityLabel =
            appointment.label ||
            noteText ||
            sym?.label ||
            t('display.specialAppointmentBadge');
          const hasRange = !appointment.endsDay && Boolean(appointment.endTime);

          return (
            <ModalShell
              open={Boolean(blockingApptNotice)}
              onClose={() => setBlockingApptNotice(null)}
              size="sm"
              zIndexClass="z-[75]"
              title={t('wizard.blockingApptTitle', { name: client.name })}
              headerIcon={<CalendarClock className="h-5 w-5" />}
              headerIconTone="warning"
              footer={
                <>
                  <Button
                    variant="secondary"
                    onClick={() => setBlockingApptNotice(null)}
                  >
                    {t('wizard.blockingApptCloseBtn')}
                  </Button>
                  <Button
                    variant="warm"
                    iconLeft={<Pencil className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => {
                      setBlockingApptNotice(null);
                      if (isNoteSymbolRef(firstRef)) {
                        setAppointmentDraftSymbolId(null);
                        setAppointmentDraftNoteText(firstRef?.noteText ?? null);
                      } else if (firstRef?.symbolId) {
                        setAppointmentDraftSymbolId(firstRef.symbolId);
                        setAppointmentDraftNoteText(null);
                      } else {
                        setAppointmentDraftSymbolId(null);
                        setAppointmentDraftNoteText(appointment.label ?? null);
                      }
                      setEditingBlockingAppt(appointment);
                    }}
                  >
                    {t('wizard.blockingApptEditBtn')}
                  </Button>
                </>
              }
            >
              <div className="flex flex-col items-center p-5 text-center sm:p-6">
                <div className="mb-4 flex items-center justify-center gap-4">
                  <PersonAvatar person={client} size="md" />
                  <div className="flex flex-col items-center gap-2 rounded-[14px] border-[1.5px] border-[var(--border-default)] bg-[var(--bg-card-sub)] px-3.5 py-2.5">
                    {sym ? (
                      <div className="flex h-12 w-12 items-center justify-center rounded-[10px] border border-[#D9CEBC] bg-[#FFFFFF] p-1 shadow-[0_1.5px_0_#D4C8B3]">
                        <img
                          src={sym.imageUrl}
                          alt={sym.label}
                          className="h-full w-full object-contain"
                        />
                      </div>
                    ) : noteText ? (
                      <span className="max-w-[160px] rounded-[8px] border border-[#E4C796] bg-[#FFF9EC] px-2.5 py-1 text-center text-[12px] font-bold text-[#4A3008]">
                        {noteText}
                      </span>
                    ) : null}
                    <span className="font-mono tabular-nums rounded-[7px] border border-[var(--accent-honey-border)] bg-[var(--accent-honey-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--accent-honey-deep)]">
                      {appointment.startTime}
                      {appointment.endTime ? `–${appointment.endTime}` : ''}
                    </span>
                  </div>
                </div>

                <p className="text-[14px] font-medium leading-relaxed text-[var(--ink-secondary)]">
                  {hasRange
                    ? t('wizard.blockingApptDescRange', {
                        name: client.name,
                        start: appointment.startTime ?? '',
                        end: appointment.endTime ?? '',
                        activity: activityLabel,
                      })
                    : t('wizard.blockingApptDescEndsDay', {
                        name: client.name,
                        time: appointment.startTime ?? '',
                        activity: activityLabel,
                      })}
                </p>
              </div>
            </ModalShell>
          );
        })()}

      {editingBlockingAppt && (
        <SpecialAppointmentModal
          open={Boolean(editingBlockingAppt)}
          editingAppointment={editingBlockingAppt}
          draftSymbolId={appointmentDraftSymbolId}
          draftNoteText={appointmentDraftNoteText}
          onOpenSymbolPicker={() =>
            setPickerTarget({ mode: 'appointment_draft' })
          }
          onEditDraftNote={() => {
            if (appointmentDraftNoteText) {
              setEditingNoteTarget({
                mode: 'appointment_draft',
                initialText: appointmentDraftNoteText,
              });
            }
          }}
          isSymbolPickerOpen={pickerTarget?.mode === 'appointment_draft'}
          presentClients={presentClients}
          symbolsById={symbolsById}
          targetDate={targetDate}
          onSave={(nextCard) => {
            handleChangeSpecialAppointments(
              specialAppointments.map((a) =>
                a.id === nextCard.id ? nextCard : a
              )
            );
            setEditingBlockingAppt(null);
            setAppointmentDraftSymbolId(null);
            setAppointmentDraftNoteText(null);
          }}
          onDelete={(apptId) => {
            handleChangeSpecialAppointments(
              specialAppointments.filter((a) => a.id !== apptId)
            );
            setEditingBlockingAppt(null);
            setAppointmentDraftSymbolId(null);
            setAppointmentDraftNoteText(null);
          }}
          onDeleteRecurring={async (apptId, recurringId) => {
            await handleDeleteRecurringAppointment(apptId, recurringId);
            setEditingBlockingAppt(null);
            setAppointmentDraftSymbolId(null);
            setAppointmentDraftNoteText(null);
          }}
          onClose={() => {
            setEditingBlockingAppt(null);
            setAppointmentDraftSymbolId(null);
            setAppointmentDraftNoteText(null);
          }}
        />
      )}

      <OneDayPersonModal
        open={Boolean(oneDayModalState)}
        role={oneDayModalState?.role ?? 'client'}
        targetDate={targetDate}
        onCreated={handleOneDayPersonCreated}
        onClose={() => setOneDayModalState(null)}
      />

      <AdjacentPeopleModal
        open={Boolean(addPeopleModalRole)}
        role={addPeopleModalRole ?? 'client'}
        adjacentPeople={(addPeopleModalRole === 'staff'
          ? allStaff
          : allClients
        ).filter((p) => p.presenceMode === 'adjacent')}
        presentPersonIds={
          addPeopleModalRole === 'staff' ? presentStaffIds : presentClientIds
        }
        onToggleAdjacent={(person) => toggleAttendance(person)}
        onCreatedAdjacent={(person) => {
          setBoot((prev) =>
            prev ? { ...prev, people: [...prev.people, person] } : prev
          );
          if (person.role === 'staff') {
            enableStaffAndOptionallyAssign(person);
          } else {
            enableClientAndOptionallyAssign(person);
          }
        }}
        onClose={() => setAddPeopleModalRole(null)}
      />

      {/* Modified Group Card Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(pendingDeleteCard)}
        title={t('wizard.deleteCardConfirmTitle')}
        message={t('wizard.deleteCardConfirmDesc')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        onCancel={() => setPendingDeleteCard(null)}
        onConfirm={() => {
          if (pendingDeleteCard) {
            removeCardFromSlot(
              pendingDeleteCard.slot.id,
              pendingDeleteCard.card.id
            );
          }
          setPendingDeleteCard(null);
        }}
      />

      {/* Rain Alternative Clear Confirmation */}
      <ConfirmDialog
        open={Boolean(pendingClearAlternative)}
        title={t('wizard.clearAlternative')}
        message="Möchtest du die Regen-Alternative wirklich entfernen?"
        confirmLabel={t('wizard.clearAlternative')}
        cancelLabel={t('common.cancel')}
        destructive
        onCancel={() => setPendingClearAlternative(null)}
        onConfirm={() => {
          if (pendingClearAlternative) {
            updateCard(
              pendingClearAlternative.slotId,
              setCardSymbolByRole(
                pendingClearAlternative.card,
                'alternative',
                null
              )
            );
          }
          setPendingClearAlternative(null);
        }}
      />

      {/* Unsaved-Changes Navigation Guard Dialog + ConfirmDialog for Discard */}
      <ModalShell
        open={pendingLeaveTarget !== null && !leaveDiscardConfirmOpen}
        onClose={() => {
          if (!leaveSaving) setPendingLeaveTarget(null);
        }}
        size="sm"
        zIndexClass="z-[85]"
        title={t('wizard.leaveDialogTitle')}
        headerIcon={<Home className="h-5 w-5" />}
        headerIconTone="warning"
        footer={
          <div className="ml-auto">
            <Button
              variant="secondary"
              disabled={leaveSaving}
              onClick={() => setPendingLeaveTarget(null)}
            >
              {t('wizard.leaveDialogStay')}
            </Button>
          </div>
        }
      >
        <div className="space-y-4 p-5 sm:p-6">
          <p className="text-[14.5px] font-medium leading-relaxed text-[var(--ink-secondary)]">
            {boot.todayPlan?.status === 'published'
              ? t('wizard.leaveDialogDescPublished')
              : t('wizard.leaveDialogDescDraft')}
          </p>

          <div className="flex flex-col gap-2.5">
            <Button
              variant="primary"
              fullWidth
              loading={leaveSaving}
              iconLeft={<Save className="h-4 w-4" aria-hidden="true" />}
              onClick={() => void handleLeaveSave()}
            >
              {leaveSaving
                ? t('wizard.leaveDialogSaving')
                : boot.todayPlan?.status === 'published'
                  ? t('wizard.leaveDialogSaveChanges')
                  : t('wizard.leaveDialogSaveDraft')}
            </Button>

            <Button
              variant="danger-soft"
              fullWidth
              disabled={leaveSaving}
              iconLeft={<Trash2 className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setLeaveDiscardConfirmOpen(true)}
            >
              {t('wizard.leaveDialogDiscard')}
            </Button>
          </div>
        </div>
      </ModalShell>

      <ConfirmDialog
        open={pendingLeaveTarget !== null && leaveDiscardConfirmOpen}
        title="Ungespeicherte Änderungen verwerfen?"
        message={
          boot.todayPlan?.status === 'published'
            ? t('wizard.leaveDialogDescPublished')
            : t('wizard.leaveDialogDescDraft')
        }
        confirmLabel={t('wizard.leaveDialogDiscard')}
        cancelLabel={t('wizard.leaveDialogStay')}
        destructive
        onCancel={() => setLeaveDiscardConfirmOpen(false)}
        onConfirm={() => {
          const target = pendingLeaveTarget ?? '/admin';
          setLeaveDiscardConfirmOpen(false);
          setPendingLeaveTarget(null);
          navigate(target);
        }}
      />
    </div>
  );
}
