import { useDroppable } from '@dnd-kit/core';
import {
  cleanSpecialAppointmentsForPublish,
  formatLocalizedShortDate,
  hasClientEndedDayBeforeSlot,
  isActivityPlanningSlot,
  isCardConfiguredForSlot,
  isClientEligibleForDuties,
  isNoteSymbolRef,
  isSlotConfigured,
  type AssociationCard,
  type Duty,
  type Person,
  type SlotSection,
  type SymbolItem,
  type Template,
  type TemplateSlot,
} from '@plan-e/shared';
import {
  ArrowRight,
  CalendarClock,
  Check,
  ChevronDown,
  ClipboardCheck,
  Clock,
  CloudRain,
  History,
  ImagePlus,
  LogOut,
  Plus,
  Repeat,
  RotateCcw,
  Sparkles,
  StickyNote,
  Trash2,
  Users,
  Utensils,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlwaysVisibleScrollArea } from '../AlwaysVisibleScrollArea';
import { FittedCardLabel } from '../FittedCardLabel';
import { PersonAvatar } from '../PersonAvatar';
import { SpecialAppointmentPreviewCard } from './SpecialAppointmentModal';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  ConfirmDialog,
  FormField,
  NoticeBanner,
  TextInput,
} from '../ui';
import {
  DraggableAssignedPerson,
  DraggablePersonChip,
  QuickAssignPlusTile,
} from './WizardDndPrimitives';
import {
  DROPPABLE_NO_RESIZE_OBSERVER,
  getActiveDragInfo,
  type WizardDropData,
} from './wizardDndTypes';

/* ============================================================================
   1. TAGESABLAUF SELECTION STEP
   ============================================================================ */

export function TemplateSelectionStep({
  templates,
  activeTemplateId,
  expandedTemplateIds,
  symbolsById,
  dutiesById,
  onSelectTemplate,
  onToggleExpanded,
}: {
  templates: Template[];
  activeTemplateId: string;
  expandedTemplateIds: Set<string>;
  symbolsById: Map<string, SymbolItem>;
  dutiesById: Map<string, Duty>;
  onSelectTemplate: (tpl: Template) => void;
  onToggleExpanded: (tplId: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="mx-auto max-w-[780px] space-y-5">
      <div>
        <div className="mb-1 text-[11.5px] font-extrabold uppercase tracking-[0.09em] text-[var(--accent-terracotta)]">
          TAGESSTRUKTUR
        </div>
        <h2 className="font-display text-[22px] font-semibold leading-tight text-[var(--ink-primary)]">
          {t('wizard.stepTemplateTitle')}
        </h2>
      </div>

      <div className="flex flex-col gap-3.5">
        {templates.map((tpl) => {
          const selected = tpl.id === activeTemplateId;
          const isExpanded = expandedTemplateIds.has(tpl.id);
          const tplChronologySlots = [...tpl.slots]
            .filter((s) => s.section === 'chronology')
            .sort((a, b) => a.sortOrder - b.sortOrder);
          const tplPlanInfoSlots = [...tpl.slots]
            .filter((s) => s.section === 'plan_info')
            .sort((a, b) => a.sortOrder - b.sortOrder);
          const totalSlotCount = tpl.slots.length;

          const resolveSlotPreviewSymbol = (
            slotItem: TemplateSlot
          ): SymbolItem | undefined => {
            if (slotItem.fixedSymbolId) {
              return symbolsById.get(slotItem.fixedSymbolId);
            }
            if (slotItem.slotType === 'duty' && slotItem.dutyId) {
              const linkedDuty = dutiesById.get(slotItem.dutyId);
              if (linkedDuty?.symbolId) {
                return symbolsById.get(linkedDuty.symbolId);
              }
            }
            return undefined;
          };

          const renderSlotPreviewIcon = (slotItem: TemplateSlot) => {
            const sym = resolveSlotPreviewSymbol(slotItem);
            if (sym) {
              return (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[#D9CEBC] bg-[#FFFFFF] p-1 shadow-[0_1px_0_#D4C8B3]">
                  <img
                    src={sym.imageUrl}
                    alt={sym.label}
                    draggable={false}
                    className="h-full w-full object-contain"
                  />
                </div>
              );
            }
            const iconStyle =
              slotItem.slotType === 'meal'
                ? 'bg-[var(--accent-honey-soft)] text-[var(--accent-honey)]'
                : slotItem.slotType === 'activity'
                  ? 'bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol)]'
                  : slotItem.slotType === 'duty'
                    ? 'bg-[var(--role-due-soft)] text-[var(--role-due)]'
                    : 'bg-[var(--bg-well)] text-[var(--ink-secondary)]';
            return (
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] ${iconStyle}`}
              >
                {slotItem.slotType === 'meal' ? (
                  <Utensils className="h-4 w-4" aria-hidden="true" />
                ) : slotItem.slotType === 'activity' ? (
                  <Users className="h-4 w-4" aria-hidden="true" />
                ) : slotItem.slotType === 'duty' ? (
                  <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
              </div>
            );
          };

          return (
            <Card
              key={tpl.id}
              variant="paper"
              className={
                selected
                  ? 'overflow-hidden !border-2 !border-[var(--brand-petrol)] shadow-[0_4px_0_#9EC7D0,0_10px_22px_-12px_rgba(33,103,120,0.2)]'
                  : 'overflow-hidden'
              }
            >
              <div className="flex items-center gap-3 px-5 py-4">
                <button
                  type="button"
                  onClick={() => onSelectTemplate(tpl)}
                  aria-pressed={selected}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-[10px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-display text-[19px] font-semibold leading-snug text-[var(--ink-primary)]">
                        {tpl.name}
                      </span>
                      {totalSlotCount > 0 && (
                        <span className="font-mono tabular-nums rounded-[7px] bg-[var(--bg-well)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--ink-secondary)]">
                          {t('wizard.templateSummaryItems', {
                            count: totalSlotCount,
                          })}
                        </span>
                      )}
                    </div>
                    {tpl.description && (
                      <p className="mt-0.5 text-[13.5px] font-medium text-[var(--ink-secondary)]">
                        {tpl.description}
                      </p>
                    )}
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-2.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onToggleExpanded(tpl.id)}
                    aria-expanded={isExpanded}
                    aria-label={
                      isExpanded
                        ? t('wizard.templateHideDetails')
                        : t('wizard.templateShowDetails')
                    }
                    iconRight={
                      <ChevronDown
                        className={`h-4 w-4 transition-transform duration-200 ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                      />
                    }
                  >
                    <span className="hidden sm:inline">
                      {isExpanded
                        ? t('wizard.templateHideDetails')
                        : t('wizard.templateShowDetails')}
                    </span>
                  </Button>

                  <button
                    type="button"
                    onClick={() => onSelectTemplate(tpl)}
                    aria-label={tpl.name}
                    aria-pressed={selected}
                    className={[
                      'inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[12px] border-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)]',
                      selected
                        ? 'border-[var(--brand-petrol-deep)] bg-[var(--brand-petrol)] text-[#FFFDF8] shadow-[0_2px_0_#14434F]'
                        : 'border-[var(--border-default)] bg-[#FFFFFF] text-transparent hover:border-[var(--brand-petrol)]',
                    ].join(' ')}
                  >
                    <Check className="h-5 w-5 stroke-[3]" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {isExpanded && (
                <div className="rounded-b-[16px] border-t border-[var(--border-hairline)] bg-[#FAF5EB] px-5 py-4">
                  {totalSlotCount === 0 && !tpl.enableSpecialAppointments ? (
                    <p className="text-[13.5px] font-medium text-[var(--ink-muted)]">
                      {t('wizard.templateNoSlots')}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                      {/* Column 1: Chronologie */}
                      <div className="space-y-2">
                        <div className="text-[11.5px] font-extrabold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                          {t('templates.boardChronologyTitle')}
                        </div>
                        {tplChronologySlots.length === 0 ? (
                          <p className="text-[13px] text-[var(--ink-muted)]">—</p>
                        ) : (
                          <ul className="space-y-1.5">
                            {tplChronologySlots.map((slotItem) => (
                              <li
                                key={slotItem.id}
                                className="flex items-center gap-2.5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-3 py-2"
                              >
                                <span className="font-mono tabular-nums w-24 shrink-0 text-[12px] font-semibold text-[var(--ink-secondary)]">
                                  {slotItem.startTime
                                    ? `${slotItem.startTime}${
                                        slotItem.endTime
                                          ? `–${slotItem.endTime}`
                                          : ''
                                      }`
                                    : t('wizard.templateUntimed')}
                                </span>
                                {renderSlotPreviewIcon(slotItem)}
                                <span className="min-w-0 flex-1 truncate text-[13.5px] font-bold text-[var(--ink-primary)]">
                                  {slotItem.title}
                                </span>
                                {slotItem.slotType === 'activity' &&
                                  slotItem.allowAlternative && (
                                    <CloudRain
                                      className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]"
                                      aria-hidden="true"
                                    />
                                  )}
                                {slotItem.fillMode === 'fixed' && (
                                  <span className="rounded-[6px] bg-[var(--bg-well)] px-1.5 py-0.5 text-[10.5px] font-bold text-[var(--ink-secondary)]">
                                    Fix
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {/* Column 2: Plan-Infos & Besondere Termine */}
                      <div className="space-y-3 md:border-l md:border-[var(--border-hairline)] md:pl-5">
                        <div className="space-y-2">
                          <div className="text-[11.5px] font-extrabold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                            {t('templates.boardPlanInfoTitle')}
                          </div>
                          {tplPlanInfoSlots.length === 0 ? (
                            <p className="text-[13px] text-[var(--ink-muted)]">—</p>
                          ) : (
                            <ul className="space-y-1.5">
                              {tplPlanInfoSlots.map((slotItem) => (
                                <li
                                  key={slotItem.id}
                                  className="flex items-center gap-2.5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-card)] px-3 py-2"
                                >
                                  {renderSlotPreviewIcon(slotItem)}
                                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-bold text-[var(--ink-primary)]">
                                    {slotItem.title}
                                  </span>
                                  {slotItem.fillMode === 'fixed' && (
                                    <span className="rounded-[6px] bg-[var(--bg-well)] px-1.5 py-0.5 text-[10.5px] font-bold text-[var(--ink-secondary)]">
                                      Fix
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>

                        {tpl.enableSpecialAppointments && (
                          <div className="flex items-center gap-2 rounded-[12px] border border-[var(--accent-honey-border)] bg-[var(--accent-honey-soft)] px-3 py-2 text-[12.5px] font-bold text-[var(--accent-honey-deep)]">
                            <CalendarClock
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span>
                              {t('wizard.templateSpecialAppointmentsEnabled')}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
   2. MEAL (`meal`) & INFO (`info`) SLOT EDITORS
   ============================================================================ */

export function MealSlotEditor({
  slot,
  card,
  symbolsById,
  onAddFood,
  onReplaceFood,
  onUpdateCard,
}: {
  slot: TemplateSlot;
  card: AssociationCard;
  symbolsById: Map<string, SymbolItem>;
  onAddFood: () => void;
  onReplaceFood: (foodIndex: number) => void;
  onUpdateCard: (next: AssociationCard) => void;
}) {
  const { t, i18n } = useTranslation();
  const [pendingRemoveFoodIndex, setPendingRemoveFoodIndex] = useState<
    number | null
  >(null);

  const anchorSymbolId =
    slot.fixedSymbolId ??
    card.symbols.find((s) => s.role === 'primary' && s.symbolId)?.symbolId;
  const anchorSymbol = anchorSymbolId
    ? symbolsById.get(anchorSymbolId)
    : undefined;
  const foodRefs = card.symbols.filter((s) => s.role === 'food');

  const updateFoodLabel = (foodIndex: number, nextLabel: string) => {
    let seen = -1;
    const nextSymbols = card.symbols.map((symRef) => {
      if (symRef.role !== 'food') return symRef;
      seen += 1;
      if (seen !== foodIndex) return symRef;
      return { ...symRef, customLabel: nextLabel || undefined };
    });
    onUpdateCard({ ...card, symbols: nextSymbols, staffIds: [], clientIds: [] });
  };

  const removeFoodAt = (foodIndex: number) => {
    let seen = -1;
    const nextSymbols = card.symbols.filter((symRef) => {
      if (symRef.role !== 'food') return true;
      seen += 1;
      return seen !== foodIndex;
    });
    onUpdateCard({ ...card, symbols: nextSymbols, staffIds: [], clientIds: [] });
  };

  return (
    <div className="mx-auto max-w-3xl">
      <Card variant="paper">
        <CardHeader
          icon={<Utensils className="h-5 w-5" />}
          iconTone="honey"
          title={slot.title}
        />
        <CardContent padding="md" className="pt-1">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-stretch">
            {/* Locked Primary Meal SymbolTile */}
            <div className="shrink-0 space-y-2.5">
              <div className="text-[12px] font-extrabold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                {t('templates.slotTypes.meal')}
              </div>
              <div className="flex h-[158px] w-[158px] shrink-0 flex-col items-center justify-between rounded-[14px] border-2 border-[var(--accent-honey-border)] bg-[#FFFFFF] p-3 text-center shadow-[0_2px_0_#E6BE80]">
                {anchorSymbol ? (
                  <>
                    <div className="flex min-h-0 w-full flex-1 items-center justify-center">
                      <img
                        src={anchorSymbol.imageUrl}
                        alt={anchorSymbol.label}
                        draggable={false}
                        className="h-22 w-22 object-contain"
                      />
                    </div>
                    <FittedCardLabel
                      text={anchorSymbol.label}
                      lang={i18n.language}
                      baseFontPx={13.5}
                      minFontPx={9.5}
                      maxHeightPx={28}
                      maxLines={2}
                      className="font-bold text-[var(--ink-primary)]"
                    />
                  </>
                ) : (
                  <div className="flex h-full items-center justify-center text-[13.5px] font-bold text-[var(--ink-secondary)]">
                    {slot.title}
                  </div>
                )}
              </div>
            </div>

            {/* Interactive Food/Drink Tray */}
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="text-[12px] font-extrabold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                {t('wizard.mealItemsLabel')}
              </div>

              <div className="flex flex-wrap gap-3 rounded-[14px] border-[1.5px] border-[#D7CCB7] bg-[var(--bg-well)] p-3.5">
                {foodRefs.map((symRef, idx) => {
                  if (isNoteSymbolRef(symRef)) {
                    const noteText = symRef.noteText?.trim() ?? '';
                    return (
                      <div
                        key={`note-${idx}`}
                        className="relative flex h-32 w-32 flex-col justify-between rounded-[12px] border-[1.5px] border-[#E4C796] bg-[#FFF9EC] p-2 shadow-[0_2px_0_#DFC08A]"
                      >
                        <button
                          type="button"
                          onClick={() => setPendingRemoveFoodIndex(idx)}
                          aria-label={t('common.delete')}
                          className="group/del absolute -top-4 -right-4 z-10 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sem-danger)]"
                        >
                          <span className="flex h-6 w-6 items-center justify-center rounded-[8px] border-[1.5px] border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] text-[var(--sem-danger-deep)] shadow-[0_1.5px_0_#DF9B97] transition-colors group-hover/del:border-[var(--sem-danger)] group-hover/del:bg-[var(--sem-danger)] group-hover/del:text-[#FFFDF8]">
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onReplaceFood(idx)}
                          title={t('symbolPicker.noteModalEditTitle')}
                          className="flex h-full w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-[9px] px-1 py-1 text-center transition hover:bg-[#FFF3D8]"
                        >
                          <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#F5E3BE] px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider text-[#6E4912]">
                            <StickyNote
                              className="h-2.5 w-2.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{t('symbolPicker.noteBadge')}</span>
                          </span>
                          <div className="flex min-h-0 w-full flex-1 items-center justify-center">
                            <FittedCardLabel
                              text={noteText}
                              lang={i18n.language}
                              baseFontPx={12}
                              minFontPx={8}
                              maxHeightPx={74}
                              maxLines={4}
                              className="font-bold text-[#4A3008]"
                            />
                          </div>
                        </button>
                      </div>
                    );
                  }

                  const sym = symRef.symbolId
                    ? symbolsById.get(symRef.symbolId)
                    : undefined;
                  if (!sym) return null;
                  return (
                    <div
                      key={`${symRef.symbolId}-${idx}`}
                      className="relative flex h-32 w-32 flex-col items-center justify-between gap-1 rounded-[12px] border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] p-2 shadow-[0_2px_0_#D4C8B3]"
                    >
                      <button
                        type="button"
                        onClick={() => setPendingRemoveFoodIndex(idx)}
                        aria-label={t('common.delete')}
                        className="group/del absolute -top-4 -right-4 z-10 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sem-danger)]"
                      >
                        <span className="flex h-6 w-6 items-center justify-center rounded-[8px] border-[1.5px] border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] text-[var(--sem-danger-deep)] shadow-[0_1.5px_0_#DF9B97] transition-colors group-hover/del:border-[var(--sem-danger)] group-hover/del:bg-[var(--sem-danger)] group-hover/del:text-[#FFFDF8]">
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onReplaceFood(idx)}
                        className="cursor-pointer rounded-[9px] p-1 transition hover:bg-[var(--bg-card-sub)]"
                        title={t('wizard.changeSymbol')}
                      >
                        <img
                          src={sym.imageUrl}
                          alt={sym.label}
                          draggable={false}
                          className="pointer-events-none h-15 w-15 select-none object-contain"
                        />
                      </button>

                      <input
                        type="text"
                        value={symRef.customLabel ?? ''}
                        onChange={(e) => updateFoodLabel(idx, e.target.value)}
                        placeholder={sym.label}
                        className="w-full rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-card-sub)] px-2 py-1 text-center text-[11.5px] font-bold text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--brand-petrol)] focus:bg-[#FFFFFF] focus:outline-none"
                      />
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={onAddFood}
                  className="flex h-32 w-32 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[12px] border-2 border-dashed border-[#BFB29A] bg-[#FFFDF8]/80 p-2 text-center text-[var(--ink-secondary)] transition-colors hover:border-[var(--brand-petrol)] hover:bg-[#FFFFFF] hover:text-[var(--brand-petrol)]"
                >
                  <Plus className="h-6 w-6 stroke-[2.3]" aria-hidden="true" />
                  <span className="text-[11.5px] font-bold leading-tight">
                    Speise / Getränk hinzufügen
                  </span>
                </button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={pendingRemoveFoodIndex !== null}
        title={t('common.delete')}
        message={(() => {
          if (pendingRemoveFoodIndex === null) return '';
          const ref = foodRefs[pendingRemoveFoodIndex];
          if (!ref) return '';
          if (isNoteSymbolRef(ref)) {
            return `„${ref.noteText?.trim() ?? ''}“ wirklich entfernen?`;
          }
          const sym = ref.symbolId ? symbolsById.get(ref.symbolId) : undefined;
          const label = ref.customLabel || sym?.label || '';
          return label
            ? `„${label}“ wirklich entfernen?`
            : 'Eintrag wirklich entfernen?';
        })()}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        onCancel={() => setPendingRemoveFoodIndex(null)}
        onConfirm={() => {
          if (pendingRemoveFoodIndex !== null) {
            removeFoodAt(pendingRemoveFoodIndex);
          }
          setPendingRemoveFoodIndex(null);
        }}
      />
    </div>
  );
}

export function InfoSlotEditor({
  slot,
  card,
  symbolsById,
  onPickSymbol,
  onUpdateCard,
}: {
  slot: TemplateSlot;
  card: AssociationCard;
  symbolsById: Map<string, SymbolItem>;
  onPickSymbol: () => void;
  onUpdateCard: (next: AssociationCard) => void;
}) {
  const { t, i18n } = useTranslation();
  const primaryRef = card.symbols.find((s) => s.role === 'primary');
  const primarySymbol = primaryRef?.symbolId
    ? symbolsById.get(primaryRef.symbolId)
    : undefined;
  const primaryNoteText = isNoteSymbolRef(primaryRef)
    ? primaryRef?.noteText?.trim()
    : undefined;

  return (
    <div className="mx-auto max-w-3xl">
      <Card variant="paper">
        <CardHeader
          icon={<Sparkles className="h-5 w-5" />}
          iconTone="petrol"
          kicker="TAGESINFO"
          title={slot.title}
        />
        <CardContent padding="md" className="pt-1">
          <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={onPickSymbol}
              className={[
                'flex h-36 w-36 shrink-0 cursor-pointer flex-col items-center justify-between rounded-[14px] p-2.5 text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)]',
                primarySymbol
                  ? 'border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] shadow-[0_2px_0_#D4C8B3] hover:-translate-y-[1px] hover:border-[var(--brand-petrol)]'
                  : primaryNoteText
                    ? 'border-[1.5px] border-[#E4C796] bg-[#FFF9EC] shadow-[0_2px_0_#DFC08A] hover:-translate-y-[1px] hover:border-[var(--accent-honey)]'
                    : 'justify-center gap-2 border-2 border-dashed border-[#BFB29A] bg-[#FFFDF8]/80 hover:border-[var(--brand-petrol)] hover:bg-[var(--brand-petrol-soft)]/60',
              ].join(' ')}
            >
              {primarySymbol ? (
                <>
                  <div className="flex min-h-0 w-full flex-1 items-center justify-center">
                    <img
                      src={primarySymbol.imageUrl}
                      alt={primarySymbol.label}
                      draggable={false}
                      className="pointer-events-none h-22 w-22 select-none object-contain"
                    />
                  </div>
                  <FittedCardLabel
                    text={primarySymbol.label}
                    lang={i18n.language}
                    baseFontPx={13}
                    minFontPx={9.5}
                    maxHeightPx={28}
                    maxLines={2}
                    className="font-bold text-[var(--ink-primary)]"
                  />
                </>
              ) : primaryNoteText ? (
                <>
                  <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#F5E3BE] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#6E4912]">
                    <StickyNote className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{t('symbolPicker.noteBadge')}</span>
                  </span>
                  <div className="flex min-h-0 w-full flex-1 items-center justify-center">
                    <FittedCardLabel
                      text={primaryNoteText}
                      lang={i18n.language}
                      baseFontPx={13}
                      minFontPx={8.5}
                      maxHeightPx={84}
                      maxLines={4}
                      className="font-bold text-[#4A3008]"
                    />
                  </div>
                </>
              ) : (
                <>
                  <ImagePlus
                    className="h-8 w-8 text-[var(--brand-petrol)]"
                    aria-hidden="true"
                  />
                  <span className="text-[12.5px] font-bold text-[var(--ink-secondary)]">
                    {t('wizard.pickSymbol')}
                  </span>
                </>
              )}
            </button>

            <div className="w-full min-w-0 flex-1">
              <FormField label="Optionale kurze Notiz">
                <TextInput
                  value={card.label ?? ''}
                  onChange={(e) =>
                    onUpdateCard({
                      ...card,
                      staffIds: [],
                      clientIds: [],
                      label: e.target.value || undefined,
                    })
                  }
                  placeholder={t('wizard.cardLabelPlaceholder')}
                />
              </FormField>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/* ============================================================================
   3. DUTY (`duty`) STEP WORKSPACE
   ============================================================================ */

export function DutyStepWorkspace({
  slot,
  duty,
  card,
  symbolsById,
  dutySortedClients,
  dutyLongestSinceClients,
  dutyRemainingClients,
  longestSinceClientIds,
  excludedSet,
  lastAssignedByClientId,
  shortfall,
  onUpdateCard,
}: {
  slot: TemplateSlot;
  duty?: Duty;
  card: AssociationCard;
  symbolsById: Map<string, SymbolItem>;
  dutySortedClients: Person[];
  dutyLongestSinceClients: Person[];
  dutyRemainingClients: Person[];
  longestSinceClientIds: Set<string>;
  excludedSet: Set<string>;
  lastAssignedByClientId: Record<string, string | null>;
  shortfall: boolean;
  onUpdateCard: (next: AssociationCard) => void;
}) {
  const { t, i18n } = useTranslation();

  const {
    isOver: isPoolOver,
    active: poolActive,
    setNodeRef: setPoolDropRef,
  } = useDroppable({
    id: `drop-client-pool:${slot.id}`,
    resizeObserverConfig: DROPPABLE_NO_RESIZE_OBSERVER,
    data: { kind: 'client-pool', slotId: slot.id } satisfies WizardDropData,
  });

  const {
    isOver: isCardOver,
    active: cardActive,
    setNodeRef: setCardDropRef,
  } = useDroppable({
    id: `drop-card:${slot.id}:${card.id}`,
    resizeObserverConfig: DROPPABLE_NO_RESIZE_OBSERVER,
    data: { kind: 'card', slotId: slot.id, cardId: card.id } satisfies WizardDropData,
  });

  const poolDragInfo = getActiveDragInfo(poolActive);
  const isClientReturnOver =
    isPoolOver &&
    poolDragInfo.personRole === 'client' &&
    Boolean(poolDragInfo.sourceCardId);
  const isDutyCardOver =
    isCardOver && getActiveDragInfo(cardActive).personRole === 'client';

  const symbolId =
    duty?.symbolId ??
    card.symbols.find((s) => s.role === 'primary')?.symbolId ??
    slot.fixedSymbolId;
  const dutySym = symbolId ? symbolsById.get(symbolId) : undefined;
  const targetCount = duty?.assigneeCount ?? 1;

  const clientMap = useMemo(
    () => new Map(dutySortedClients.map((p) => [p.id, p])),
    [dutySortedClients]
  );
  const assignedClients = card.clientIds
    .map((id) => clientMap.get(id))
    .filter((p): p is Person => Boolean(p));
  const assignedSet = useMemo(() => new Set(card.clientIds), [card.clientIds]);
  const availableClients = dutySortedClients.filter(
    (p) => !assignedSet.has(p.id)
  );
  const capacityMet = assignedClients.length >= targetCount;

  const renderPoolClient = (person: Person) => {
    const isExcluded = excludedSet.has(person.id);
    const lastDate = lastAssignedByClientId[person.id] ?? null;
    const isDue = longestSinceClientIds.has(person.id);
    const isAssigned = assignedSet.has(person.id);
    const formattedShortDate = lastDate
      ? formatLocalizedShortDate(lastDate, i18n.language)
      : null;

    return (
      <DraggablePersonChip
        key={person.id}
        person={person}
        assigned={isAssigned}
        dimmed={isExcluded}
        badgeTone={isExcluded ? 'rose' : 'stone'}
        frameTone={isDue ? 'teal' : 'default'}
        badgeIcon={
          !isExcluded && formattedShortDate ? (
            <Clock
              className="h-3 w-3 shrink-0 text-[var(--ink-muted)]"
              aria-hidden="true"
            />
          ) : undefined
        }
        badgeText={
          isExcluded
            ? t('duties.excludedBadge')
            : (formattedShortDate ?? t('wizard.dutyNeverDone'))
        }
        badgeTitle={
          isExcluded
            ? t('duties.excludedBadge')
            : formattedShortDate
              ? t('wizard.dutyLastDone', { date: formattedShortDate })
              : t('wizard.dutyNeverDone')
        }
      />
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
      {/* Left Client Pool Sidebar (segmented in Fällig & Übrig, matching Activity blueprint) */}
      <aside
        ref={setPoolDropRef}
        className={[
          'relative flex shrink-0 flex-col overflow-hidden border-b border-[#D7CCB7] transition-colors md:w-[46%] md:border-r md:border-b-0 lg:w-[48%]',
          isClientReturnOver
            ? 'bg-[#EAF2FB] ring-2 ring-dashed ring-[#2162A8] ring-inset'
            : 'bg-[var(--bg-well)]',
        ].join(' ')}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#D7CCB7] bg-[#E5DAC7] px-3.5 py-2.5">
          <span className="text-[13.5px] font-extrabold text-[var(--ink-primary)]">
            {t('common.clients')}
          </span>
          <span
            className={[
              'font-mono tabular-nums rounded-[7px] px-2 py-0.5 text-[11.5px] font-semibold',
              capacityMet
                ? 'bg-[var(--sem-success-soft)] text-[var(--sem-success)]'
                : 'bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol)]',
            ].join(' ')}
          >
            {t('wizard.dutyCapacityCounter', {
              assigned: assignedClients.length,
              target: targetCount,
            })}{' '}
            zugewiesen
          </span>
        </div>

        <AlwaysVisibleScrollArea
          scrollbarSize="lg"
          className="min-h-0 flex-1"
          viewportClassName="p-3.5"
        >
          <div className="space-y-4">
          {dutyLongestSinceClients.length > 0 && (
            <div className="rounded-[14px] border-[1.5px] border-[#0F7B7F] bg-[#E6F5F5] p-3">
              <div className="mb-2.5 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#0F7B7F]">
                <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t('wizard.dutyLongestSinceBubble')}</span>
              </div>
              <div className="flex flex-wrap gap-2.5">
                {dutyLongestSinceClients.map(renderPoolClient)}
              </div>
            </div>
          )}

          {(dutyRemainingClients.length > 0 || dutySortedClients.length === 0) && (
            <div className="space-y-2.5 px-0.5">
              <div className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[var(--ink-secondary)]">
                {t('wizard.dutyRemainingPoolHeader', {
                  duty: duty?.name ?? slot.title,
                })}
              </div>
              <div className="flex flex-wrap gap-2.5">
                {dutyRemainingClients.map(renderPoolClient)}
                {dutySortedClients.length === 0 && (
                  <span className="text-[13px] font-medium text-[var(--ink-muted)]">
                    {t('people.noClientsYet')}
                  </span>
                )}
              </div>
            </div>
          )}
          </div>
        </AlwaysVisibleScrollArea>

        {isClientReturnOver && (
          <div className="pointer-events-none absolute inset-x-2 bottom-2 z-20 flex justify-center">
            <span className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#2162A8] px-3 py-1.5 text-[11.5px] font-bold text-[#FFFDF8] shadow-md">
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{t('wizard.returnToPoolDropActive')}</span>
            </span>
          </div>
        )}
      </aside>

      {/* Right Dotted Canvas: Centered Target Duty Card */}
      <div className="bg-magnet-dots flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto p-5">
        {shortfall && assignedClients.length < targetCount && (
          <NoticeBanner tone="warning" className="w-full max-w-lg">
            {t('wizard.dutyShortfallHint', {
              assigned: assignedClients.length,
              target: targetCount,
            })}
          </NoticeBanner>
        )}

        <div ref={setCardDropRef} className="w-full max-w-lg">
          <Card
            variant="paper"
            padding="md"
            className={
              isDutyCardOver
                ? '!border-2 !border-[var(--brand-petrol)] ring-2 ring-[var(--brand-petrol)]/35'
                : ''
            }
          >
            <div className="flex flex-col items-center gap-3.5">
              {/* Duty SymbolTile */}
              <div className="flex h-28 w-28 flex-col items-center justify-between rounded-[14px] border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] p-2 text-center shadow-[0_2px_0_#D4C8B3]">
                {dutySym ? (
                  <>
                    <div className="flex min-h-0 w-full flex-1 items-center justify-center">
                      <img
                        src={dutySym.imageUrl}
                        alt={duty?.name?.trim() || slot.title?.trim() || dutySym.label}
                        draggable={false}
                        decoding="async"
                        className="pointer-events-none h-16 w-16 select-none object-contain"
                      />
                    </div>
                    <FittedCardLabel
                      text={duty?.name?.trim() || slot.title?.trim() || dutySym.label}
                      lang={i18n.language}
                      baseFontPx={11.5}
                      minFontPx={8.5}
                      maxHeightPx={24}
                      maxLines={2}
                      className="font-bold text-[var(--ink-primary)]"
                    />
                  </>
                ) : (
                  <div className="flex h-full items-center justify-center text-[var(--role-due)]">
                    <ClipboardCheck className="h-10 w-10" aria-hidden="true" />
                  </div>
                )}
              </div>

              {/* Capacity Counter directly under the symbol */}
              <span
                className={[
                  'font-mono tabular-nums rounded-[8px] border px-2.5 py-0.5 text-[12px] font-bold',
                  capacityMet
                    ? 'border-[var(--sem-success-border)] bg-[var(--sem-success-soft)] text-[var(--sem-success)]'
                    : 'border-[var(--sem-warning-border)] bg-[var(--sem-warning-soft)] text-[var(--sem-warning-deep)]',
                ].join(' ')}
              >
                {t('wizard.dutyCapacityCounter', {
                  assigned: assignedClients.length,
                  target: targetCount,
                })}
              </span>

              {/* Assigned Clients Drop Zone */}
              <div
                className={[
                  'flex w-full flex-wrap items-start justify-center gap-2.5 rounded-[14px] border p-3.5 transition-colors',
                  isDutyCardOver
                    ? 'border-[#0F7B7F] bg-[#D8F0F0]'
                    : 'border-[#D8E8FA] bg-[#EAF3FD]',
                ].join(' ')}
              >
                {assignedClients.map((person) => {
                  const lastDate = lastAssignedByClientId[person.id] ?? null;
                  const isExcluded =
                    excludedSet.has(person.id) ||
                    !isClientEligibleForDuties(person);
                  const isDue = longestSinceClientIds.has(person.id);
                  const formattedShortDate = lastDate
                    ? formatLocalizedShortDate(lastDate, i18n.language)
                    : null;

                  return (
                    <DraggableAssignedPerson
                      key={person.id}
                      slotId={slot.id}
                      cardId={card.id}
                      person={person}
                      frameTone={isDue ? 'teal' : 'default'}
                      onRemovePerson={(pid) =>
                        onUpdateCard({
                          ...card,
                          staffIds: [],
                          clientIds: card.clientIds.filter((id) => id !== pid),
                        })
                      }
                      cornerBubble={
                        isDue ? (
                          <span
                            title={t('wizard.dutyLongestSinceBubble')}
                            className="pointer-events-none absolute -top-1.5 -left-1.5 z-10 inline-flex h-5.5 w-5.5 items-center justify-center rounded-full border-2 border-[#FFFDF8] bg-[#0F7B7F] text-[#FFFDF8] shadow-xs"
                          >
                            <History className="h-3 w-3" aria-hidden="true" />
                          </span>
                        ) : null
                      }
                      extraBadges={
                        <div className="flex w-[92px] flex-col gap-0.5">
                          <span
                            title={
                              formattedShortDate
                                ? t('wizard.dutyLastDone', {
                                    date: formattedShortDate,
                                  })
                                : t('wizard.dutyNeverDone')
                            }
                            className="font-mono tabular-nums inline-flex w-full items-center justify-center gap-1 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-card)] px-1 py-0.5 text-center text-[10px] font-bold leading-tight text-[var(--ink-secondary)]"
                          >
                            {formattedShortDate ? (
                              <>
                                <Clock
                                  className="h-3 w-3 shrink-0 text-[var(--ink-muted)]"
                                  aria-hidden="true"
                                />
                                <span className="whitespace-nowrap">
                                  {formattedShortDate}
                                </span>
                              </>
                            ) : (
                              <span className="truncate">
                                {t('wizard.dutyNeverDone')}
                              </span>
                            )}
                          </span>
                          {isExcluded && (
                            <span className="w-full truncate rounded-[7px] border border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] px-1 py-0.5 text-center text-[9.5px] font-bold leading-tight text-[var(--sem-danger-deep)]">
                              {t('wizard.dutyExcludedOverride')}
                            </span>
                          )}
                        </div>
                      }
                    />
                  );
                })}

                {!capacityMet && (
                  <QuickAssignPlusTile
                    acceptRole="client"
                    availablePeople={availableClients}
                    tileSizeClass="h-[92px] w-[92px]"
                    onQuickAssign={(pid) => {
                      if (pid && !card.clientIds.includes(pid)) {
                        onUpdateCard({
                          ...card,
                          staffIds: [],
                          clientIds: [...card.clientIds, pid],
                        });
                      }
                    }}
                    renderPersonCornerBubble={(person) =>
                      longestSinceClientIds.has(person.id) ? (
                        <span
                          title={t('wizard.dutyLongestSinceBubble')}
                          className="pointer-events-none absolute -top-1.5 -left-1.5 z-10 inline-flex h-5.5 w-5.5 items-center justify-center rounded-full border-2 border-[#FFFDF8] bg-[#0F7B7F] text-[#FFFDF8] shadow-xs"
                        >
                          <History className="h-3 w-3" aria-hidden="true" />
                        </span>
                      ) : null
                    }
                    getPersonFrameTone={(person) =>
                      longestSinceClientIds.has(person.id) ? 'teal' : 'default'
                    }
                  />
                )}
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   4. PRÜFEN & AUSSPIELEN (`review`) STEP
   ============================================================================ */

export function ReviewStepSection({
  activeTemplate,
  steps,
  presentStaff,
  presentClients,
  presentClientIds,
  staffMap,
  clientMap,
  symbolsById,
  dutiesById,
  slotEntries,
  specialAppointments,
  onOpenStepFromReview,
}: {
  activeTemplate: Template;
  steps: Array<{ id: string; kind: string }>;
  presentStaff: Person[];
  presentClients: Person[];
  presentClientIds: string[];
  staffMap: Map<string, Person>;
  clientMap: Map<string, Person>;
  symbolsById: Map<string, SymbolItem>;
  dutiesById?: Map<string, Duty>;
  slotEntries: Record<string, AssociationCard[]>;
  specialAppointments: AssociationCard[];
  onOpenStepFromReview: (stepIdx: number) => void;
}) {
  const { t } = useTranslation();

  const staffStepIdx = steps.findIndex((s) => s.kind === 'attendance_staff');
  const clientsStepIdx = steps.findIndex((s) => s.kind === 'attendance_clients');
  const apptsIdx = steps.findIndex((s) => s.kind === 'special_appointments');

  const sortedAppts = cleanSpecialAppointmentsForPublish(
    specialAppointments,
    presentClientIds
  );

  const sectionLabel = (section: SlotSection): string =>
    section === 'chronology'
      ? t('wizard.sectionChronology')
      : t('wizard.sectionPlanInfo');

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Attendance Summary (Staff & Clients) */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card
          variant={staffStepIdx >= 0 ? 'interactive' : 'paper'}
          onClick={
            staffStepIdx >= 0
              ? () => onOpenStepFromReview(staffStepIdx)
              : undefined
          }
          className={staffStepIdx >= 0 ? 'cursor-pointer' : ''}
        >
          <CardHeader
            kicker="ANWESENHEIT"
            title={`${t('wizard.stepAttendanceStaffShort')} (${presentStaff.length})`}
            action={
              staffStepIdx >= 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  className="min-h-[44px]"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenStepFromReview(staffStepIdx);
                  }}
                >
                  {t('wizard.editStep')}
                </Button>
              ) : undefined
            }
          />
          <CardContent padding="md" className="pt-0">
            <div className="rounded-[14px] border border-[var(--role-staff-border)] bg-[var(--role-staff-soft)] p-3">
              <div className="flex flex-wrap gap-1.5">
                {presentStaff.map((p) => (
                  <PersonAvatar key={p.id} person={p} size="sm" />
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card
          variant={clientsStepIdx >= 0 ? 'interactive' : 'paper'}
          onClick={
            clientsStepIdx >= 0
              ? () => onOpenStepFromReview(clientsStepIdx)
              : undefined
          }
          className={clientsStepIdx >= 0 ? 'cursor-pointer' : ''}
        >
          <CardHeader
            kicker="ANWESENHEIT"
            title={`${t('wizard.stepAttendanceClientsShort')} (${presentClients.length})`}
            action={
              clientsStepIdx >= 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  className="min-h-[44px]"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenStepFromReview(clientsStepIdx);
                  }}
                >
                  {t('wizard.editStep')}
                </Button>
              ) : undefined
            }
          />
          <CardContent padding="md" className="pt-0">
            <div className="rounded-[14px] border border-[#D8E8FA] bg-[#EAF3FD] p-3">
              <div className="flex flex-wrap gap-1.5">
                {presentClients.map((p) => (
                  <PersonAvatar key={p.id} person={p} size="sm" />
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Special Appointments Summary */}
      {activeTemplate.enableSpecialAppointments && (
        <Card
          variant={apptsIdx >= 0 ? 'interactive' : 'paper'}
          onClick={
            apptsIdx >= 0 ? () => onOpenStepFromReview(apptsIdx) : undefined
          }
          className={apptsIdx >= 0 ? 'cursor-pointer' : ''}
        >
          <CardHeader
            kicker="EINZELTERMINE"
            title={`${t('wizard.stepSpecialAppointmentsShort')} (${sortedAppts.length})`}
            action={
              apptsIdx >= 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  className="min-h-[44px]"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenStepFromReview(apptsIdx);
                  }}
                >
                  {t('wizard.editStep')}
                </Button>
              ) : undefined
            }
          />
          <CardContent padding="md" className="pt-0">
            {sortedAppts.length === 0 ? (
              <p className="text-[14px] font-medium text-[var(--ink-muted)]">
                {t('wizard.appointmentEmptyList')}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {sortedAppts.map((appt) => {
                  const firstRef = appt.symbols[0];
                  const isNote = isNoteSymbolRef(firstRef);
                  const symId = firstRef?.symbolId;
                  const sym = symId ? symbolsById.get(symId) : undefined;
                  const apptClients = appt.clientIds
                    .map((cid) => clientMap.get(cid))
                    .filter((p): p is Person => Boolean(p));
                  const timeLabel = `${appt.startTime ?? ''}${
                    appt.endTime ? `–${appt.endTime}` : ''
                  }`;

                  return (
                    <SpecialAppointmentPreviewCard
                      key={appt.id}
                      timeLabel={timeLabel}
                      endsDay={Boolean(appt.endsDay)}
                      symbol={sym}
                      noteText={isNote ? firstRef?.noteText : appt.label}
                      clients={apptClients}
                      compact
                      badges={
                        appt.recurringAppointmentId ? (
                          <span className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--brand-petrol)]">
                            <Repeat className="h-3 w-3" aria-hidden="true" />
                            <span>{t('wizard.recurringBadge')}</span>
                          </span>
                        ) : undefined
                      }
                    />
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* All Slots Summary */}
      <div className="space-y-4">
        {activeTemplate.slots.map((slot) => {
          const cards = slotEntries[slot.id] ?? [];
          const targetIdx = steps.findIndex((s) => s.id === `slot:${slot.id}`);
          const configured = isSlotConfigured(slot, cards);
          const canEdit = slot.fillMode !== 'fixed' && targetIdx >= 0;
          const linkedDuty =
            slot.slotType === 'duty' && slot.dutyId
              ? dutiesById?.get(slot.dutyId)
              : undefined;
          const effectiveDutyTitle =
            slot.slotType === 'duty'
              ? linkedDuty?.name?.trim() || slot.title?.trim() || ''
              : '';

          return (
            <Card
              key={slot.id}
              variant={canEdit ? 'interactive' : 'paper'}
              onClick={
                canEdit ? () => onOpenStepFromReview(targetIdx) : undefined
              }
              className={canEdit ? 'cursor-pointer' : ''}
            >
              <CardHeader
                kicker={sectionLabel(slot.section)}
                title={
                  <span className="inline-flex flex-wrap items-center gap-2.5">
                    {slot.startTime && (
                      <span className="font-mono tabular-nums rounded-[8px] border border-[var(--accent-honey-border)] bg-[var(--accent-honey-soft)] px-2.5 py-0.5 text-[13px] font-semibold text-[var(--accent-honey-deep)]">
                        {slot.startTime}
                        {slot.endTime ? `–${slot.endTime}` : ''}
                      </span>
                    )}
                    <span>{effectiveDutyTitle || slot.title}</span>
                  </span>
                }
                action={
                  slot.fillMode === 'fixed' ? (
                    <span className="rounded-[8px] bg-[var(--bg-well)] px-2.5 py-1 text-[11.5px] font-bold text-[var(--ink-secondary)]">
                      {t('wizard.fixedSlotBadge')}
                    </span>
                  ) : canEdit ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="min-h-[44px]"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenStepFromReview(targetIdx);
                      }}
                    >
                      {t('wizard.editStep')}
                    </Button>
                  ) : undefined
                }
              />

              <CardContent padding="md" className="pt-0">
                {slot.slotType === 'meal' ? (
                  (() => {
                    const mealCard = cards[0];
                    const anchorId =
                      slot.fixedSymbolId ??
                      mealCard?.symbols.find((s) => s.role === 'primary')
                        ?.symbolId;
                    const anchorSym = anchorId
                      ? symbolsById.get(anchorId)
                      : undefined;
                    const foodRefs =
                      mealCard?.symbols.filter((s) => s.role === 'food') ?? [];

                    return (
                      <div className="flex flex-wrap items-center gap-3">
                        {anchorSym && (
                          <div className="flex items-center gap-2.5 rounded-[12px] border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] px-3 py-2 shadow-[0_2px_0_#D4C8B3]">
                            <img
                              src={anchorSym.imageUrl}
                              alt={anchorSym.label}
                              className="h-11 w-11 object-contain"
                            />
                            <span className="text-[14px] font-bold text-[var(--ink-primary)]">
                              {anchorSym.label}
                            </span>
                          </div>
                        )}
                        {foodRefs.length > 0 && (
                          <>
                            <ArrowRight
                              className="h-4 w-4 text-[var(--ink-muted)]"
                              aria-hidden="true"
                            />
                            {foodRefs.map((ref, idx) => {
                              if (isNoteSymbolRef(ref) && ref.noteText) {
                                return (
                                  <div
                                    key={`note-${idx}`}
                                    className="flex items-center gap-1.5 rounded-[12px] border-[1.5px] border-[#E4C796] bg-[#FFF9EC] px-3 py-2 shadow-[0_2px_0_#DFC08A]"
                                  >
                                    <StickyNote
                                      className="h-3.5 w-3.5 shrink-0 text-[#8E5306]"
                                      aria-hidden="true"
                                    />
                                    <span className="text-[13px] font-bold text-[#4A3008]">
                                      {ref.noteText}
                                    </span>
                                  </div>
                                );
                              }
                              const sym = ref.symbolId
                                ? symbolsById.get(ref.symbolId)
                                : undefined;
                              if (!sym) return null;
                              return (
                                <div
                                  key={`${ref.symbolId}-${idx}`}
                                  className="flex items-center gap-2 rounded-[12px] border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] px-3 py-2 shadow-[0_2px_0_#D4C8B3]"
                                >
                                  <img
                                    src={sym.imageUrl}
                                    alt={ref.customLabel ?? sym.label}
                                    className="h-9 w-9 object-contain"
                                  />
                                  <span className="text-[13px] font-bold text-[var(--ink-primary)]">
                                    {ref.customLabel || sym.label}
                                  </span>
                                </div>
                              );
                            })}
                          </>
                        )}
                      </div>
                    );
                  })()
                ) : !configured ? (
                  <p className="text-[14px] font-medium text-[var(--ink-muted)]">
                    {t('wizard.emptySlotSummary')}
                  </p>
                ) : (
                  <div
                    className={
                      isActivityPlanningSlot(slot.slotType)
                        ? 'grid grid-cols-1 gap-3 md:grid-cols-2'
                        : 'space-y-3'
                    }
                  >
                    {cards
                      .filter((c) => isCardConfiguredForSlot(slot, c))
                      .map((card) => {
                        const primaryRef = card.symbols.find(
                          (s) => s.role === 'primary'
                        );
                        const primarySym = primaryRef?.symbolId
                          ? symbolsById.get(primaryRef.symbolId)
                          : undefined;
                        const primaryNote = isNoteSymbolRef(primaryRef)
                          ? primaryRef?.noteText
                          : undefined;

                        const altRef = card.symbols.find(
                          (s) => s.role === 'alternative'
                        );
                        const altSym = altRef?.symbolId
                          ? symbolsById.get(altRef.symbolId)
                          : undefined;
                        const altNote = isNoteSymbolRef(altRef)
                          ? altRef?.noteText
                          : undefined;

                        const staff = card.staffIds
                          .map((id) => staffMap.get(id))
                          .filter((p): p is Person => Boolean(p));
                        const clients = card.clientIds
                          .filter(
                            (id) =>
                              !(
                                slot.startTime &&
                                slot.section !== 'plan_info' &&
                                hasClientEndedDayBeforeSlot(
                                  slot,
                                  id,
                                  specialAppointments
                                )
                              )
                          )
                          .map((id) => clientMap.get(id))
                          .filter((p): p is Person => Boolean(p));

                        const isActivity = isActivityPlanningSlot(slot.slotType);

                        if (isActivity) {
                          const renderMiniChip = (p: Person, roleTone: 'staff' | 'client') => {
                            const initials = p.name
                              .split(/\s+/)
                              .map((part) => part[0]?.toUpperCase() ?? '')
                              .slice(0, 2)
                              .join('');
                            return (
                              <div
                                key={p.id}
                                title={p.name}
                                className={[
                                  'inline-flex items-center gap-2 rounded-full border py-0.5 pr-3 pl-0.5 text-[12.5px] font-bold shadow-2xs',
                                  roleTone === 'staff'
                                    ? 'border-[var(--role-staff-border)] bg-[var(--role-staff-soft)] text-[var(--role-staff-deep)]'
                                    : 'border-[#9EC1E8] bg-[#EAF2FB] text-[#184B82]',
                                ].join(' ')}
                              >
                                <span
                                  className={[
                                    'flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border-[1.5px] text-[10px] font-extrabold text-[#FFFDF8]',
                                    roleTone === 'staff'
                                      ? 'border-[#187958] bg-[#187958]'
                                      : 'border-[#2162A8] bg-[#2162A8]',
                                  ].join(' ')}
                                >
                                  {p.photoUrl ? (
                                    <img
                                      src={p.photoUrl}
                                      alt={p.name}
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <span>{initials}</span>
                                  )}
                                </span>
                                <span className="max-w-[110px] truncate">{p.name}</span>
                              </div>
                            );
                          };

                          return (
                            <div
                              key={card.id}
                              className="flex flex-col gap-2.5 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-card-sub)] p-3"
                            >
                              {(primarySym ||
                                primaryNote ||
                                altSym ||
                                altNote ||
                                card.label) && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {primarySym ? (
                                    <div className="flex items-center gap-2 rounded-[10px] border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] px-2.5 py-1.5 shadow-[0_1.5px_0_#D4C8B3]">
                                      <img
                                        src={primarySym.imageUrl}
                                        alt={primarySym.label}
                                        className="h-8 w-8 object-contain"
                                      />
                                      <span className="text-[12.5px] font-bold text-[var(--ink-primary)]">
                                        {primarySym.label}
                                      </span>
                                    </div>
                                  ) : primaryNote ? (
                                    <div className="flex items-center gap-1.5 rounded-[10px] border-[1.5px] border-[#E4C796] bg-[#FFF9EC] px-2.5 py-1.5 shadow-[0_1.5px_0_#DFC08A]">
                                      <StickyNote
                                        className="h-3.5 w-3.5 shrink-0 text-[#8E5306]"
                                        aria-hidden="true"
                                      />
                                      <span className="text-[12.5px] font-bold text-[#4A3008]">
                                        {primaryNote}
                                      </span>
                                    </div>
                                  ) : null}

                                  {(altSym || altNote) && (
                                    <>
                                      <span className="flex h-6 w-6 items-center justify-center rounded-full border border-[#D9CEBC] bg-[#EAE2D3] text-[var(--ink-secondary)]">
                                        <CloudRain
                                          className="h-3 w-3"
                                          aria-hidden="true"
                                        />
                                      </span>
                                      {altSym ? (
                                        <div className="flex items-center gap-2 rounded-[10px] border-[1.5px] border-dashed border-[#6D94B8] bg-[#EFF5FB] px-2.5 py-1.5 shadow-[0_1.5px_0_#BFD3E6]">
                                          <img
                                            src={altSym.imageUrl}
                                            alt={altSym.label}
                                            className="h-8 w-8 object-contain"
                                          />
                                          <span className="text-[12.5px] font-bold text-[var(--ink-primary)]">
                                            {altSym.label}
                                          </span>
                                        </div>
                                      ) : (
                                        <div className="flex items-center gap-1.5 rounded-[10px] border-[1.5px] border-dashed border-[#6D94B8] bg-[#EFF5FB] px-2.5 py-1.5 shadow-[0_1.5px_0_#BFD3E6]">
                                          <StickyNote
                                            className="h-3.5 w-3.5 shrink-0 text-[#476885]"
                                            aria-hidden="true"
                                          />
                                          <span className="text-[12.5px] font-bold text-[#2D475E]">
                                            {altNote}
                                          </span>
                                        </div>
                                      )}
                                    </>
                                  )}
                                </div>
                              )}

                              {(staff.length > 0 || clients.length > 0) && (
                                <div className="flex flex-col gap-1.5">
                                  {staff.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1.5 rounded-[10px] border border-[var(--role-staff-border)] bg-[var(--role-staff-soft)] p-1.5">
                                      {staff.map((p) => renderMiniChip(p, 'staff'))}
                                    </div>
                                  )}
                                  {clients.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1.5 rounded-[10px] border border-[#D8E8FA] bg-[#EAF3FD] p-1.5">
                                      {clients.map((p) => renderMiniChip(p, 'client'))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        }

                        const effectiveNonActivitySym =
                          slot.slotType === 'duty'
                            ? (linkedDuty?.symbolId
                                ? symbolsById.get(linkedDuty.symbolId)
                                : undefined) ??
                              primarySym ??
                              (slot.fixedSymbolId
                                ? symbolsById.get(slot.fixedSymbolId)
                                : undefined)
                            : primarySym ??
                              (slot.fixedSymbolId
                                ? symbolsById.get(slot.fixedSymbolId)
                                : undefined);
                        const effectiveNonActivitySymLabel =
                          slot.slotType === 'duty' && effectiveDutyTitle
                            ? effectiveDutyTitle
                            : effectiveNonActivitySym?.label ?? '';

                        return (
                          <div
                            key={card.id}
                            className="flex flex-wrap items-center gap-3.5 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-card-sub)] p-3.5"
                          >
                            {effectiveNonActivitySym ? (
                              <div className="flex items-center gap-2 rounded-[12px] border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] px-3 py-2 shadow-[0_2px_0_#D4C8B3]">
                                <img
                                  src={effectiveNonActivitySym.imageUrl}
                                  alt={effectiveNonActivitySymLabel}
                                  className="h-11 w-11 object-contain"
                                />
                                <span className="text-[13.5px] font-bold text-[var(--ink-primary)]">
                                  {effectiveNonActivitySymLabel}
                                </span>
                              </div>
                            ) : primaryNote ? (
                              <div className="flex items-center gap-2 rounded-[12px] border-[1.5px] border-[#E4C796] bg-[#FFF9EC] px-3 py-2 shadow-[0_2px_0_#DFC08A]">
                                <StickyNote
                                  className="h-4 w-4 shrink-0 text-[#8E5306]"
                                  aria-hidden="true"
                                />
                                <span className="text-[13.5px] font-bold text-[#4A3008]">
                                  {primaryNote}
                                </span>
                              </div>
                            ) : null}

                            {card.label && (
                              <span className="text-[14px] font-bold text-[var(--ink-primary)]">
                                {card.label}
                              </span>
                            )}

                            <div className="flex flex-wrap items-center gap-1.5">
                              {staff.map((p) => (
                                <PersonAvatar key={p.id} person={p} size="sm" />
                              ))}
                              {clients.map((p) => (
                                <PersonAvatar key={p.id} person={p} size="sm" />
                              ))}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
