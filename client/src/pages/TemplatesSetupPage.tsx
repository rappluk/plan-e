import {
  BUNDLED_DISPLAY_LANGUAGES,
  formatLocalizedDate,
  getDefaultViewConfig,
  type BootstrapPayload,
  type Duty,
  type Person,
  type SlotSection,
  type SlotType,
  type SymbolItem,
  type Template,
  type TemplateSlot,
  type TemplateSlotSubStep,
  type TemplateView,
  type ViewType,
} from '@plan-e/shared';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ImagePlus,
  Languages,
  ListChecks,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  StickyNote,
  Trash2,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AdminHeader } from '../components/AdminHeader';
import { PersonAvatar } from '../components/PersonAvatar';
import { SymbolPickerModal } from '../components/SymbolPickerModal';
import {
  createTemplate,
  deleteTemplate,
  duplicateTemplate,
  fetchBootstrap,
  TemplateInUseError,
  updateTemplate,
} from '../lib/api';

type EditorTab = 'chronology' | 'plan_info' | 'sub_chronology' | 'special_views';

interface DraftTemplateState {
  id: string;
  name: string;
  description: string;
  enableSpecialAppointments: boolean;
  slots: TemplateSlot[];
  views: TemplateView[];
}

const FOREIGN_LANGS = BUNDLED_DISPLAY_LANGUAGES.filter((l) => l.code !== 'de');

function cloneTemplateToDraft(tpl: Template, views: TemplateView[]): DraftTemplateState {
  return {
    id: tpl.id,
    name: tpl.name,
    description: tpl.description,
    enableSpecialAppointments: tpl.enableSpecialAppointments,
    slots: tpl.slots
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((s) => ({
        ...s,
        titleTranslations: { ...(s.titleTranslations ?? {}) },
        targetClientIds: [...s.targetClientIds],
        subSteps: (s.subSteps ?? []).map((st) => ({
          ...st,
          labelTranslations: { ...(st.labelTranslations ?? {}) },
          targetClientIds: [...(st.targetClientIds ?? [])],
        })),
        wizardHint: s.wizardHint ?? null,
      })),
    views: views
      .filter((v) => v.templateId === tpl.id)
      .map((v) => ({
        ...v,
        config: {
          ...v.config,
          includedSections: [...v.config.includedSections],
          includedSlotIds: [...(v.config.includedSlotIds ?? [])],
        },
      })),
  };
}

function makeTempId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function suggestNextTime(slots: TemplateSlot[], section: SlotSection): {
  startTime: string | null;
  endTime: string | null;
} {
  if (section === 'plan_info') return { startTime: null, endTime: null };
  const timed = slots
    .filter((s) => s.section === section && s.startTime)
    .map((s) => s.endTime || s.startTime!)
    .sort();
  if (timed.length === 0) return { startTime: '10:00', endTime: '11:00' };
  const last = timed[timed.length - 1];
  const [h, m] = last.split(':').map(Number);
  const startTotal = Math.min(22 * 60, h * 60 + m);
  const endTotal = Math.min(23 * 60 + 30, startTotal + 60);
  const fmt = (mins: number) =>
    `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  return { startTime: fmt(startTotal), endTime: fmt(endTotal) };
}

export function TemplatesSetupPage() {
  const { t, i18n } = useTranslation();
  const [boot, setBoot] = useState<BootstrapPayload | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftTemplateState | null>(null);
  const [baselineJson, setBaselineJson] = useState<string>('');
  const [activeTab, setActiveTab] = useState<EditorTab>('chronology');

  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [inUseDates, setInUseDates] = useState<string[] | null>(null);

  const [expandedTransSlotIds, setExpandedTransSlotIds] = useState<Set<string>>(new Set());
  const [expandedClientsSlotIds, setExpandedClientsSlotIds] = useState<Set<string>>(new Set());
  const [expandedSubStepsSlotIds, setExpandedSubStepsSlotIds] = useState<Set<string>>(new Set());
  const [expandedHintSlotIds, setExpandedHintSlotIds] = useState<Set<string>>(new Set());

  const [pickerTarget, setPickerTarget] = useState<
    | { kind: 'slot_fixed'; slotId: string; slotType: SlotType }
    | { kind: 'substep'; slotId: string; stepId: string; slotType: SlotType }
    | null
  >(null);

  const load = useCallback(async (preferTemplateId?: string) => {
    const res = await fetchBootstrap();
    setBoot(res);
    const targetId =
      preferTemplateId && res.templates.some((tpl) => tpl.id === preferTemplateId)
        ? preferTemplateId
        : (res.todayPlan?.templateId &&
            res.templates.some((tpl) => tpl.id === res.todayPlan?.templateId)
            ? res.todayPlan.templateId
            : res.templates[0]?.id ?? null);

    if (targetId) {
      const tpl = res.templates.find((item) => item.id === targetId);
      if (tpl) {
        const nextDraft = cloneTemplateToDraft(tpl, res.views);
        setSelectedId(tpl.id);
        setDraft(nextDraft);
        setBaselineJson(JSON.stringify(nextDraft));
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const isDirty = useMemo(() => {
    if (!draft) return false;
    return JSON.stringify(draft) !== baselineJson;
  }, [draft, baselineJson]);

  const symbolsById = useMemo(
    () => new Map((boot?.symbols ?? []).map((s) => [s.id, s])),
    [boot?.symbols]
  );
  const clients: Person[] = useMemo(
    () => (boot?.people ?? []).filter((p) => p.role === 'client'),
    [boot?.people]
  );
  const duties: Duty[] = boot?.duties ?? [];

  const selectTemplate = (tpl: Template) => {
    if (!boot) return;
    const nextDraft = cloneTemplateToDraft(tpl, boot.views);
    setSelectedId(tpl.id);
    setDraft(nextDraft);
    setBaselineJson(JSON.stringify(nextDraft));
    setConfirmDelete(false);
    setInUseDates(null);
    setErrorMsg(null);
  };

  const handleCreateTemplate = async () => {
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await createTemplate({
        name: t('templates.newTemplateDefaultName'),
        description: '',
        enableSpecialAppointments: true,
        slots: [
          {
            section: 'chronology',
            sortOrder: 1,
            startTime: '10:00',
            endTime: '12:00',
            timeLabel: 'Vormittag',
            title: 'Vormittags-Angebot',
            slotType: 'activity_group',
            fillMode: 'prompt_daily',
          },
          {
            section: 'chronology',
            sortOrder: 2,
            startTime: '12:30',
            endTime: '13:30',
            timeLabel: 'Mittag',
            title: 'Mittagessen',
            slotType: 'meal',
            fillMode: 'prompt_daily',
            fixedSymbolId: 'sym-lunch',
          },
        ],
      });
      await load(res.template.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleDuplicate = async () => {
    if (!draft) return;
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await duplicateTemplate(draft.id, {});
      await load(res.template.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!draft) return;
    setSaving(true);
    setErrorMsg(null);
    setSavedToast(false);
    try {
      // Re-index sortOrder sequentially per section
      const sectionCounters: Record<SlotSection, number> = {
        chronology: 0,
        sub_chronology: 0,
        plan_info: 0,
      };
      const normalizedSlots = draft.slots.map((slot) => {
        sectionCounters[slot.section] += 1;
        return {
          ...(slot.id.startsWith('tmp-') ? {} : { id: slot.id }),
          section: slot.section,
          sortOrder: sectionCounters[slot.section],
          startTime: slot.section === 'plan_info' ? null : slot.startTime || null,
          endTime: slot.section === 'plan_info' ? null : slot.endTime || null,
          timeLabel: slot.section === 'plan_info' ? null : slot.timeLabel?.trim() || null,
          title: slot.title.trim() || 'Ohne Titel',
          titleTranslations: slot.titleTranslations ?? {},
          slotType: slot.slotType,
          fillMode: slot.fillMode,
          fixedSymbolId: slot.fixedSymbolId || null,
          dutyId: slot.slotType === 'duty' ? slot.dutyId || duties[0]?.id || null : null,
          targetClientIds: slot.targetClientIds,
          subSteps: (slot.subSteps ?? []).map((st) => ({
            ...st,
            targetClientIds: st.targetClientIds ?? [],
            labelTranslations: st.labelTranslations ?? {},
          })),
          wizardHint: slot.wizardHint?.trim() || null,
        };
      });

      const normalizedViews = draft.views.map((v) => ({
        ...(v.id.startsWith('tmp-') ? {} : { id: v.id }),
        name: v.name.trim() || 'Spezial-Ansicht',
        viewType: v.viewType,
        targetClientId: v.targetClientId,
        isDefault: v.isDefault,
        config: v.config,
      }));

      await updateTemplate(draft.id, {
        name: draft.name.trim() || 'Tagesablauf',
        description: draft.description.trim(),
        enableSpecialAppointments: draft.enableSpecialAppointments,
        slots: normalizedSlots,
        views: normalizedViews,
      });

      await load(draft.id);
      setSavedToast(true);
      window.setTimeout(() => setSavedToast(false), 2500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    if (!boot || !selectedId) return;
    const tpl = boot.templates.find((item) => item.id === selectedId);
    if (tpl) {
      const nextDraft = cloneTemplateToDraft(tpl, boot.views);
      setDraft(nextDraft);
      setBaselineJson(JSON.stringify(nextDraft));
      setErrorMsg(null);
    }
  };

  const handleDelete = async (force = false) => {
    if (!draft) return;
    setBusyAction(true);
    setErrorMsg(null);
    try {
      await deleteTemplate(draft.id, force);
      setConfirmDelete(false);
      setInUseDates(null);
      await load();
    } catch (err) {
      if (err instanceof TemplateInUseError) {
        setInUseDates(err.affectedDates);
      } else {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setBusyAction(false);
    }
  };

  const updateSlot = (slotId: string, updater: (prev: TemplateSlot) => TemplateSlot) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            slots: prev.slots.map((s) => (s.id === slotId ? updater(s) : s)),
          }
        : prev
    );
  };

  const addSlot = (section: SlotSection) => {
    if (!draft) return;
    const times = suggestNextTime(draft.slots, section);
    const defaultDuty = duties[0];
    const newSlot: TemplateSlot = {
      id: makeTempId('tmp-slot'),
      templateId: draft.id,
      section,
      sortOrder: draft.slots.filter((s) => s.section === section).length + 1,
      startTime: times.startTime,
      endTime: times.endTime,
      timeLabel: null,
      title:
        section === 'plan_info'
          ? 'Neue Plan-Info'
          : section === 'sub_chronology'
            ? 'Sonder-Programmpunkt'
            : 'Neuer Programmpunkt',
      titleTranslations: {},
      slotType: section === 'plan_info' ? 'simple_symbol' : 'activity_group',
      fillMode: 'prompt_daily',
      fixedSymbolId: null,
      dutyId: defaultDuty?.id ?? null,
      targetClientIds: [],
      subSteps: [],
      wizardHint: null,
    };
    setDraft({ ...draft, slots: [...draft.slots, newSlot] });
    if (section === 'sub_chronology') {
      setExpandedClientsSlotIds((prev) => new Set(prev).add(newSlot.id));
    }
  };

  const removeSlot = (slotId: string) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            slots: prev.slots.filter((s) => s.id !== slotId),
            views: prev.views.map((v) => ({
              ...v,
              config: {
                ...v.config,
                includedSlotIds: (v.config.includedSlotIds ?? []).filter((id) => id !== slotId),
                focusSlotId: v.config.focusSlotId === slotId ? null : v.config.focusSlotId,
              },
            })),
          }
        : prev
    );
  };

  const moveSlotInSection = (section: SlotSection, slotId: string, dir: -1 | 1) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const inSec = prev.slots.filter((s) => s.section === section);
      const others = prev.slots.filter((s) => s.section !== section);
      const idx = inSec.findIndex((s) => s.id === slotId);
      const targetIdx = idx + dir;
      if (idx < 0 || targetIdx < 0 || targetIdx >= inSec.length) return prev;
      const reordered = [...inSec];
      [reordered[idx], reordered[targetIdx]] = [reordered[targetIdx], reordered[idx]];
      return { ...prev, slots: [...others, ...reordered] };
    });
  };

  const toggleSet = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (!boot || !draft) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-600">
        {t('common.loading')}
      </div>
    );
  }

  const chronologySlots = draft.slots.filter((s) => s.section === 'chronology');
  const planInfoSlots = draft.slots.filter((s) => s.section === 'plan_info');
  const subChronologySlots = draft.slots.filter((s) => s.section === 'sub_chronology');
  const isUsedToday = boot.todayPlan?.templateId === draft.id;
  const canDeleteTemplate = boot.templates.length > 1;

  const renderSlotList = (section: SlotSection, sectionSlots: TemplateSlot[]) => (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-black tracking-wider text-slate-500 uppercase">
          {section === 'chronology'
            ? t('wizard.sectionChronology')
            : section === 'plan_info'
              ? t('wizard.sectionPlanInfo')
              : t('wizard.sectionSubChronology')}
        </h3>
        <button
          type="button"
          onClick={() => addSlot(section)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-sm font-extrabold text-white shadow-xs transition hover:bg-violet-700"
        >
          <Plus className="h-4 w-4" />
          <span>{t('templates.addSlotBtn')}</span>
        </button>
      </div>

      {sectionSlots.length === 0 ? (
        <div className="rounded-3xl border-2 border-dashed border-slate-300 bg-white p-10 text-center text-sm font-semibold text-slate-500">
          {t('templates.emptySectionHint')}
        </div>
      ) : (
        <div className="space-y-4">
          {sectionSlots.map((slot, idx) => {
            const fixedSym = slot.fixedSymbolId ? symbolsById.get(slot.fixedSymbolId) : undefined;
            const subSteps = slot.subSteps ?? [];
            const transOpen = expandedTransSlotIds.has(slot.id);
            const clientsOpen =
              expandedClientsSlotIds.has(slot.id) ||
              (section === 'sub_chronology' && slot.targetClientIds.length > 0);
            const subStepsOpen =
              expandedSubStepsSlotIds.has(slot.id) || subSteps.length > 0;
            const hintOpen =
              expandedHintSlotIds.has(slot.id) || Boolean(slot.wizardHint?.trim());

            return (
              <div
                key={slot.id}
                className="space-y-4 rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-sm font-black text-white">
                      {idx + 1}
                    </span>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveSlotInSection(section, slot.id, -1)}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                      aria-label="Nach oben"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === sectionSlots.length - 1}
                      onClick={() => moveSlotInSection(section, slot.id, 1)}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                      aria-label="Nach unten"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeSlot(slot.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t('common.delete')}</span>
                  </button>
                </div>

                {/* Primary Slot Fields */}
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                  <div className="md:col-span-2">
                    <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                      {t('templates.slotTitleLabel')}
                    </label>
                    <input
                      type="text"
                      value={slot.title}
                      onChange={(e) =>
                        updateSlot(slot.id, (prev) => ({ ...prev, title: e.target.value }))
                      }
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base font-bold text-slate-900 focus:border-violet-500 focus:outline-none"
                    />
                  </div>

                  {section !== 'plan_info' && (
                    <>
                      <div>
                        <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                          {t('templates.slotStartLabel')}
                        </label>
                        <input
                          type="time"
                          value={slot.startTime ?? ''}
                          onChange={(e) =>
                            updateSlot(slot.id, (prev) => ({
                              ...prev,
                              startTime: e.target.value || null,
                            }))
                          }
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-900 tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                          {t('templates.slotEndLabel')}
                        </label>
                        <input
                          type="time"
                          value={slot.endTime ?? ''}
                          onChange={(e) =>
                            updateSlot(slot.id, (prev) => ({
                              ...prev,
                              endTime: e.target.value || null,
                            }))
                          }
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-900 tabular-nums"
                        />
                      </div>
                    </>
                  )}
                </div>

                <div className="grid gap-4 md:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                      {t('templates.slotTypeLabel')}
                    </label>
                    <select
                      value={slot.slotType}
                      onChange={(e) => {
                        const nextType = e.target.value as SlotType;
                        updateSlot(slot.id, (prev) => {
                          if (nextType === 'duty') {
                            const duty = duties.find((d) => d.id === prev.dutyId) ?? duties[0];
                            return {
                              ...prev,
                              slotType: nextType,
                              dutyId: duty?.id ?? null,
                              fixedSymbolId: duty?.symbolId ?? prev.fixedSymbolId,
                            };
                          }
                          return {
                            ...prev,
                            slotType: nextType,
                            dutyId: null,
                          };
                        });
                      }}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900"
                    >
                      <option value="meal">{t('templates.slotTypes.meal')}</option>
                      <option value="activity_group">
                        {t('templates.slotTypes.activity_group')}
                      </option>
                      <option value="activity_group_alt">
                        {t('templates.slotTypes.activity_group_alt')}
                      </option>
                      <option value="duty">{t('templates.slotTypes.duty')}</option>
                      <option value="simple_symbol">
                        {t('templates.slotTypes.simple_symbol')}
                      </option>
                      {slot.slotType === 'symbol_person_assoc' && (
                        <option value="symbol_person_assoc">
                          {t('templates.slotTypes.symbol_person_assoc')}
                        </option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                      {t('templates.fillModeLabel')}
                    </label>
                    <select
                      value={slot.fillMode}
                      onChange={(e) =>
                        updateSlot(slot.id, (prev) => ({
                          ...prev,
                          fillMode: e.target.value as 'prompt_daily' | 'fixed',
                        }))
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900"
                    >
                      <option value="prompt_daily">{t('templates.fillPromptDaily')}</option>
                      <option value="fixed">{t('templates.fillFixed')}</option>
                    </select>
                  </div>

                  {slot.slotType === 'duty' ? (
                    <div>
                      <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                        {t('templates.slotDutyLabel')}
                      </label>
                      <select
                        value={slot.dutyId ?? ''}
                        onChange={(e) => {
                          const duty = duties.find((d) => d.id === e.target.value);
                          updateSlot(slot.id, (prev) => ({
                            ...prev,
                            dutyId: e.target.value || null,
                            title: duty ? duty.name : prev.title,
                            titleTranslations: duty
                              ? { ...(duty.nameTranslations ?? {}) }
                              : prev.titleTranslations,
                            fixedSymbolId: duty?.symbolId ?? prev.fixedSymbolId,
                          }));
                        }}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900"
                      >
                        {duties.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (slot.slotType === 'meal' || slot.fillMode === 'fixed') ? (
                    <div>
                      <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                        {t('templates.slotSymbolLabel')}
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setPickerTarget({
                              kind: 'slot_fixed',
                              slotId: slot.id,
                              slotType: slot.slotType,
                            })
                          }
                          className="inline-flex w-full items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-sm font-bold text-slate-800 hover:bg-slate-100"
                        >
                          {fixedSym ? (
                            <>
                              <img
                                src={fixedSym.imageUrl}
                                alt={fixedSym.label}
                                className="h-7 w-7 object-contain"
                              />
                              <span className="truncate">{fixedSym.label}</span>
                            </>
                          ) : (
                            <>
                              <ImagePlus className="h-5 w-5 text-slate-500" />
                              <span>{t('templates.slotPickSymbol')}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Expandable Row: Translations & Target Clients */}
                <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => toggleSet(setExpandedTransSlotIds, slot.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                  >
                    <Languages className="h-3.5 w-3.5" />
                    <span>{t('templates.slotTitleTranslations')}</span>
                  </button>

                  {section !== 'plan_info' && (
                    <button
                      type="button"
                      onClick={() => toggleSet(setExpandedClientsSlotIds, slot.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                        slot.targetClientIds.length > 0
                          ? 'border-blue-300 bg-blue-50 text-blue-900'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Users className="h-3.5 w-3.5" />
                      <span>
                        {slot.targetClientIds.length > 0
                          ? t('templates.slotTargetClients', {
                              count: slot.targetClientIds.length,
                            })
                          : t('templates.slotTargetClientsAll')}
                      </span>
                    </button>
                  )}

                  {section !== 'plan_info' && (
                    <button
                      type="button"
                      onClick={() => toggleSet(setExpandedSubStepsSlotIds, slot.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                        subSteps.length > 0
                          ? 'border-violet-300 bg-violet-50 text-violet-900'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <ListChecks className="h-3.5 w-3.5" />
                      <span>
                        {t('templates.subStepsSectionTitle', { count: subSteps.length })}
                      </span>
                      {subStepsOpen ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}

                  {slot.fillMode === 'prompt_daily' && (
                    <button
                      type="button"
                      onClick={() => toggleSet(setExpandedHintSlotIds, slot.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                        slot.wizardHint?.trim()
                          ? 'border-amber-300 bg-amber-50 text-amber-900'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <StickyNote className="h-3.5 w-3.5" />
                      <span>
                        {slot.wizardHint?.trim()
                          ? t('templates.slotWizardHintBtnActive')
                          : t('templates.slotWizardHintBtn')}
                      </span>
                    </button>
                  )}
                </div>

                {/* Daily Planning Hint Drawer */}
                {slot.fillMode === 'prompt_daily' && hintOpen && (
                  <div className="space-y-1.5 rounded-2xl border border-amber-200 bg-amber-50/50 p-3">
                    <label className="block text-xs font-extrabold tracking-wide text-amber-950 uppercase">
                      {t('templates.slotWizardHintLabel')}
                    </label>
                    <input
                      type="text"
                      maxLength={240}
                      placeholder={t('templates.slotWizardHintPlaceholder')}
                      value={slot.wizardHint ?? ''}
                      onChange={(e) =>
                        updateSlot(slot.id, (prev) => ({
                          ...prev,
                          wizardHint: e.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-amber-500 focus:outline-none"
                    />
                    <p className="text-xs text-slate-600">
                      {t('templates.slotWizardHintHelp')}
                    </p>
                  </div>
                )}

                {/* Title Translations Drawer */}
                {transOpen && (
                  <div className="grid gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-3">
                    {FOREIGN_LANGS.map((lang) => (
                      <div key={lang.code} className="flex items-center gap-2">
                        <span className="w-8 shrink-0 text-xs font-black text-slate-500 uppercase">
                          {lang.code}
                        </span>
                        <input
                          type="text"
                          placeholder={lang.nativeName}
                          value={slot.titleTranslations?.[lang.code] ?? ''}
                          onChange={(e) =>
                            updateSlot(slot.id, (prev) => ({
                              ...prev,
                              titleTranslations: {
                                ...(prev.titleTranslations ?? {}),
                                [lang.code]: e.target.value,
                              },
                            }))
                          }
                          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {/* Target Clients Picker */}
                {clientsOpen && section !== 'plan_info' && (
                  <div className="rounded-2xl border border-blue-200 bg-sky-50/50 p-3">
                    <div className="mb-2 text-xs font-extrabold text-blue-900 uppercase">
                      {t('templates.slotTargetClients', { count: slot.targetClientIds.length })}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {clients.map((client) => {
                        const selected = slot.targetClientIds.includes(client.id);
                        return (
                          <button
                            key={client.id}
                            type="button"
                            onClick={() =>
                              updateSlot(slot.id, (prev) => ({
                                ...prev,
                                targetClientIds: selected
                                  ? prev.targetClientIds.filter((id) => id !== client.id)
                                  : [...prev.targetClientIds, client.id],
                              }))
                            }
                            className={`flex items-center gap-2 rounded-2xl border-2 px-2.5 py-1 transition ${
                              selected
                                ? 'border-blue-600 bg-blue-100'
                                : 'border-slate-200 bg-white opacity-70 hover:opacity-100'
                            }`}
                          >
                            <PersonAvatar person={client} size="sm" />
                            {selected && <Check className="h-4 w-4 text-blue-700" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Nested Sub-Steps Builder */}
                {subStepsOpen && section !== 'plan_info' && (
                  <div className="space-y-2.5 rounded-2xl border border-violet-200 bg-violet-50/40 p-3.5">
                    {subSteps.map((step, sIdx) => {
                      const stepSym = symbolsById.get(step.symbolId);
                      return (
                        <div
                          key={step.id}
                          className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-violet-200 bg-white p-2.5"
                        >
                          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-black text-white">
                            {sIdx + 1}
                          </span>

                          <button
                            type="button"
                            onClick={() =>
                              setPickerTarget({
                                kind: 'substep',
                                slotId: slot.id,
                                stepId: step.id,
                                slotType: slot.slotType,
                              })
                            }
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-slate-50 p-1 hover:bg-slate-100"
                          >
                            {stepSym ? (
                              <img
                                src={stepSym.imageUrl}
                                alt={stepSym.label}
                                className="h-9 w-9 object-contain"
                              />
                            ) : (
                              <ImagePlus className="h-5 w-5 text-slate-400" />
                            )}
                          </button>

                          <input
                            type="text"
                            placeholder={t('templates.subStepLabelPlaceholder')}
                            value={step.label ?? ''}
                            onChange={(e) =>
                              updateSlot(slot.id, (prev) => ({
                                ...prev,
                                subSteps: (prev.subSteps ?? []).map((st) =>
                                  st.id === step.id ? { ...st, label: e.target.value } : st
                                ),
                              }))
                            }
                            className="min-w-[160px] flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-sm font-bold text-slate-900"
                          />

                          <input
                            type="text"
                            placeholder={t('templates.subStepDurationPlaceholder')}
                            value={step.durationLabel ?? ''}
                            onChange={(e) =>
                              updateSlot(slot.id, (prev) => ({
                                ...prev,
                                subSteps: (prev.subSteps ?? []).map((st) =>
                                  st.id === step.id
                                    ? { ...st, durationLabel: e.target.value }
                                    : st
                                ),
                              }))
                            }
                            className="w-32 rounded-xl border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-800"
                          />

                          {slot.slotType === 'meal' && (
                            <label className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-950">
                              <input
                                type="checkbox"
                                checked={Boolean(step.attachDailyFood)}
                                onChange={(e) =>
                                  updateSlot(slot.id, (prev) => ({
                                    ...prev,
                                    subSteps: (prev.subSteps ?? []).map((st) =>
                                      st.id === step.id
                                        ? { ...st, attachDailyFood: e.target.checked }
                                        : st
                                    ),
                                  }))
                                }
                              />
                              <span>{t('templates.subStepAttachFood')}</span>
                            </label>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              updateSlot(slot.id, (prev) => ({
                                ...prev,
                                subSteps: (prev.subSteps ?? []).filter((st) => st.id !== step.id),
                              }))
                            }
                            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                            aria-label={t('common.delete')}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => {
                        const fallbackSymId = boot.symbols[0]?.id ?? 'sym-walk';
                        const newStep: TemplateSlotSubStep = {
                          id: makeTempId('tmp-sub'),
                          symbolId: fallbackSymId,
                          label: boot.symbols[0]?.label ?? 'Schritt',
                          labelTranslations: {},
                          targetClientIds: [],
                        };
                        updateSlot(slot.id, (prev) => ({
                          ...prev,
                          subSteps: [...(prev.subSteps ?? []), newStep],
                        }));
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-violet-300 bg-white px-3 py-1.5 text-xs font-extrabold text-violet-900 hover:bg-violet-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{t('templates.addSubStepBtn')}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const renderSpecialViewsTab = () => (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-600">{t('templates.specialViewsHint')}</p>
        <button
          type="button"
          onClick={() => {
            const newView: TemplateView = {
              id: makeTempId('tmp-view'),
              templateId: draft.id,
              name: 'Neue Spezial-Ansicht',
              viewType: 'custom_sections',
              targetClientId: null,
              isDefault: false,
              config: getDefaultViewConfig('custom_sections'),
            };
            setDraft({ ...draft, views: [...draft.views, newView] });
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-sm font-extrabold text-white shadow-xs hover:bg-violet-700"
        >
          <Plus className="h-4 w-4" />
          <span>{t('templates.addSpecialViewBtn')}</span>
        </button>
      </div>

      <div className="space-y-4">
        {draft.views.map((view) => (
          <div
            key={view.id}
            className="space-y-4 rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="grid flex-1 gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  placeholder={t('templates.specialViewNamePlaceholder')}
                  value={view.name}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            views: prev.views.map((v) =>
                              v.id === view.id ? { ...v, name: e.target.value } : v
                            ),
                          }
                        : prev
                    )
                  }
                  className="rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-bold text-slate-900"
                />
                <select
                  value={view.viewType}
                  onChange={(e) => {
                    const nextType = e.target.value as ViewType;
                    setDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            views: prev.views.map((v) =>
                              v.id === view.id
                                ? {
                                    ...v,
                                    viewType: nextType,
                                    config: getDefaultViewConfig(nextType),
                                  }
                                : v
                            ),
                          }
                        : prev
                    );
                  }}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900"
                >
                  <option value="group_overview">{t('displaysPage.viewTypes.group_overview')}</option>
                  <option value="single_client">{t('displaysPage.viewTypes.single_client')}</option>
                  <option value="current_item_focus">
                    {t('displaysPage.viewTypes.current_item_focus')}
                  </option>
                  <option value="custom_sections">
                    {t('displaysPage.viewTypes.custom_sections')}
                  </option>
                </select>
              </div>

              <button
                type="button"
                onClick={() =>
                  setDraft((prev) =>
                    prev
                      ? { ...prev, views: prev.views.filter((v) => v.id !== view.id) }
                      : prev
                  )
                }
                className="rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            {view.viewType === 'current_item_focus' && (
              <div>
                <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                  {t('templates.specialViewFocusSlotLabel')}
                </label>
                <select
                  value={view.config.focusSlotId ?? ''}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            views: prev.views.map((v) =>
                              v.id === view.id
                                ? {
                                    ...v,
                                    config: { ...v.config, focusSlotId: e.target.value || null },
                                  }
                                : v
                            ),
                          }
                        : prev
                    )
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900"
                >
                  <option value="">{t('templates.specialViewFocusAuto')}</option>
                  {draft.slots
                    .filter((s) => s.section !== 'plan_info')
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.startTime ? `${s.startTime} · ` : ''}
                        {s.title}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {view.viewType === 'custom_sections' && (
              <div>
                <label className="mb-2 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                  {t('templates.specialViewIncludedSlotsLabel')}
                </label>
                <div className="flex flex-wrap gap-2">
                  {draft.slots.map((s) => {
                    const checked = (view.config.includedSlotIds ?? []).includes(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() =>
                          setDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  views: prev.views.map((v) =>
                                    v.id === view.id
                                      ? {
                                          ...v,
                                          config: {
                                            ...v.config,
                                            includedSlotIds: checked
                                              ? (v.config.includedSlotIds ?? []).filter(
                                                  (id) => id !== s.id
                                                )
                                              : [...(v.config.includedSlotIds ?? []), s.id],
                                          },
                                        }
                                      : v
                                  ),
                                }
                              : prev
                          )
                        }
                        className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                          checked
                            ? 'border-violet-600 bg-violet-100 text-violet-950'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {s.startTime ? `${s.startTime} ` : ''}
                        {s.title}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      <AdminHeader
        backTo="/admin/system"
        backLabel={t('dashboard.backToAdminArea')}
        title={t('templates.pageTitle')}
        subtitle={t('templates.pageSubtitle')}
      />

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        {/* Template Selector Strip */}
        <section className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {boot.templates.map((tpl) => {
              const selected = tpl.id === draft.id;
              const activeToday = boot.todayPlan?.templateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => selectTemplate(tpl)}
                  className={`flex items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left transition ${
                    selected
                      ? 'border-violet-600 bg-violet-50 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-base font-black text-slate-900">{tpl.name}</span>
                      {activeToday && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-emerald-800">
                          {t('templates.activeTodayBadge')}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-slate-500">
                      {t('templates.slotCount', { count: tpl.slots.length })}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void handleDuplicate()}
              className="inline-flex items-center gap-1.5 rounded-2xl border-2 border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Copy className="h-4 w-4" />
              <span>{t('templates.duplicateBtn')}</span>
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void handleCreateTemplate()}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>{t('templates.newTemplateBtn')}</span>
            </button>
          </div>
        </section>

        {/* Sticky Dirty Save Bar */}
        {(isDirty || savedToast || errorMsg) && (
          <div
            className={`sticky top-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 px-5 py-3 shadow-md ${
              errorMsg
                ? 'border-rose-300 bg-rose-50'
                : savedToast && !isDirty
                  ? 'border-emerald-300 bg-emerald-50'
                  : 'border-amber-400 bg-amber-50'
            }`}
          >
            <div className="space-y-0.5">
              {errorMsg ? (
                <p className="text-sm font-bold text-rose-800">{errorMsg}</p>
              ) : savedToast && !isDirty ? (
                <p className="inline-flex items-center gap-1.5 text-sm font-extrabold text-emerald-900">
                  <Check className="h-4 w-4" />
                  <span>{t('templates.savedToast')}</span>
                </p>
              ) : (
                <>
                  <div className="text-sm font-black text-amber-950">
                    {t('templates.unsavedChanges')}
                  </div>
                  {isUsedToday && (
                    <div className="inline-flex items-center gap-1 text-xs font-bold text-amber-900">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>{t('templates.liveRolloutHint')}</span>
                    </div>
                  )}
                </>
              )}
            </div>

            {isDirty && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleDiscard}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>{t('templates.discardBtn')}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveDraft()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-5 py-2 text-sm font-extrabold text-white shadow-xs hover:bg-violet-700 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>
                    {saving ? t('templates.savingBtn') : t('templates.saveChangesBtn')}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Template Metadata Card */}
        <section className="space-y-4 rounded-3xl border-2 border-slate-200 bg-white p-6 shadow-xs">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                {t('templates.metaNameLabel')}
              </label>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-lg font-black text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                {t('templates.metaDescLabel')}
              </label>
              <input
                type="text"
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-semibold text-slate-800"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
            <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-bold text-slate-800">
              <input
                type="checkbox"
                checked={draft.enableSpecialAppointments}
                onChange={(e) =>
                  setDraft({ ...draft, enableSpecialAppointments: e.target.checked })
                }
                className="h-4 w-4 rounded accent-violet-600"
              />
              <span>{t('templates.metaSpecialAppts')}</span>
            </label>

            <div>
              {!canDeleteTemplate ? (
                <span className="text-xs font-semibold text-slate-400">
                  {t('templates.lastTemplateHint')}
                </span>
              ) : inUseDates ? (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs">
                  <span className="font-bold text-rose-900">
                    {t('templates.deleteInUseWarning')}{' '}
                    {inUseDates
                      .map((d) => formatLocalizedDate(d, i18n.language))
                      .join(', ')}
                  </span>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleDelete(true)}
                    className="rounded-lg bg-rose-600 px-3 py-1 font-bold text-white hover:bg-rose-700"
                  >
                    {t('templates.deleteForceConfirm')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInUseDates(null);
                      setConfirmDelete(false);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-bold text-slate-700"
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              ) : !confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t('templates.deleteBtn')}</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-rose-800">
                    {t('templates.deleteConfirm')}
                  </span>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleDelete(false)}
                    className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    {t('common.delete')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700"
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              {
                key: 'chronology',
                label: t('templates.tabChronology', { count: chronologySlots.length }),
              },
              {
                key: 'plan_info',
                label: t('templates.tabPlanInfo', { count: planInfoSlots.length }),
              },
              {
                key: 'sub_chronology',
                label: t('templates.tabSubChronology', {
                  count: subChronologySlots.length,
                }),
              },
              {
                key: 'special_views',
                label: t('templates.tabSpecialViews', { count: draft.views.length }),
              },
            ] as Array<{ key: EditorTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`rounded-2xl px-4 py-2.5 text-sm font-extrabold transition ${
                activeTab === tab.key
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Active Tab Content */}
        {activeTab === 'chronology' && renderSlotList('chronology', chronologySlots)}
        {activeTab === 'plan_info' && renderSlotList('plan_info', planInfoSlots)}
        {activeTab === 'sub_chronology' &&
          renderSlotList('sub_chronology', subChronologySlots)}
        {activeTab === 'special_views' && renderSpecialViewsTab()}
      </main>

      {pickerTarget && (
        <SymbolPickerModal
          symbols={boot.symbols}
          usageStats={boot.symbolUsage}
          slotType={pickerTarget.slotType}
          onSymbolCreated={(sym: SymbolItem) =>
            setBoot((prev) =>
              prev ? { ...prev, symbols: [...prev.symbols, sym] } : prev
            )
          }
          onSelect={(sym) => {
            if (pickerTarget.kind === 'slot_fixed') {
              updateSlot(pickerTarget.slotId, (prev) => ({
                ...prev,
                fixedSymbolId: sym.id,
              }));
            } else {
              updateSlot(pickerTarget.slotId, (prev) => ({
                ...prev,
                subSteps: (prev.subSteps ?? []).map((st) =>
                  st.id === pickerTarget.stepId
                    ? { ...st, symbolId: sym.id, label: sym.label }
                    : st
                ),
              }));
            }
            setPickerTarget(null);
          }}
          onClose={() => setPickerTarget(null)}
        />
      )}
    </div>
  );
}
