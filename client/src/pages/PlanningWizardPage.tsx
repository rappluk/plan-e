import {
  DndContext,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import type {
  AssociationCard,
  BootstrapPayload,
  Person,
  SymbolItem,
  TemplateSlot,
} from '@plan-e/shared';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  GripVertical,
  ImagePlus,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PersonAvatar } from '../components/PersonAvatar';
import { SymbolPickerModal } from '../components/SymbolPickerModal';
import { fetchBootstrap, saveDailyPlan } from '../lib/api';

function makeCardId(): string {
  return `card-${Math.random().toString(36).slice(2, 10)}`;
}

function DraggablePersonChip({
  person,
  unassignedWarning,
}: {
  person: Person;
  unassignedWarning?: boolean;
}) {
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `person:${person.id}`,
    data: { person },
  });

  const style = {
    transform: CSS.Translate.toString(transform),
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className={`inline-flex cursor-grab items-center gap-1.5 rounded-2xl transition active:cursor-grabbing ${
        isDragging ? 'z-30 opacity-60 ring-2 ring-blue-500' : ''
      }`}
    >
      <GripVertical className="h-4 w-4 text-slate-400" />
      <PersonAvatar person={person} size="sm" />
      {unassignedWarning && (
        <span
          title={t('wizard.unassignedWarning')}
          className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800"
        >
          <AlertCircle className="mr-1 h-3 w-3" />!
        </span>
      )}
    </div>
  );
}

function DroppableAssociationCard({
  slotId,
  card,
  symbolsById,
  presentPeople,
  canRemove,
  onPickSymbol,
  onUpdateCard,
  onRemoveCard,
}: {
  slotId: string;
  card: AssociationCard;
  symbolsById: Map<string, SymbolItem>;
  presentPeople: Person[];
  canRemove: boolean;
  onPickSymbol: () => void;
  onUpdateCard: (next: AssociationCard) => void;
  onRemoveCard: () => void;
}) {
  const { t } = useTranslation();
  const dropId = `drop:${slotId}:${card.id}`;
  const { isOver, setNodeRef } = useDroppable({
    id: dropId,
    data: { slotId, cardId: card.id },
  });

  const primarySymbolId = card.symbols.find((s) => s.role === 'primary')?.symbolId;
  const primarySymbol = primarySymbolId ? symbolsById.get(primarySymbolId) : undefined;
  const peopleMap = useMemo(
    () => new Map(presentPeople.map((p) => [p.id, p])),
    [presentPeople]
  );

  const removePersonFromCard = (personId: string) => {
    onUpdateCard({
      ...card,
      staffIds: card.staffIds.filter((id) => id !== personId),
      clientIds: card.clientIds.filter((id) => id !== personId),
    });
  };

  const quickAssignPerson = (personId: string) => {
    if (!personId) return;
    const p = peopleMap.get(personId);
    if (!p) return;
    if (p.role === 'staff' && !card.staffIds.includes(p.id)) {
      onUpdateCard({ ...card, staffIds: [...card.staffIds, p.id] });
    } else if (p.role === 'client' && !card.clientIds.includes(p.id)) {
      onUpdateCard({ ...card, clientIds: [...card.clientIds, p.id] });
    }
  };

  const availableToAdd = presentPeople.filter(
    (p) => !card.staffIds.includes(p.id) && !card.clientIds.includes(p.id)
  );

  return (
    <div
      ref={setNodeRef}
      className={`rounded-2xl border-2 p-4 transition ${
        isOver
          ? 'border-blue-600 bg-blue-50/60 shadow-md'
          : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        {/* Symbol Picker Target */}
        <button
          type="button"
          onClick={onPickSymbol}
          className="flex h-28 w-28 shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-2 text-center hover:border-blue-500 hover:bg-blue-50"
        >
          {primarySymbol ? (
            <>
              <img
                src={primarySymbol.imageUrl}
                alt={primarySymbol.label}
                className="h-16 w-16 object-contain"
              />
              <span className="line-clamp-1 text-xs font-bold text-slate-800">
                {primarySymbol.label}
              </span>
            </>
          ) : (
            <>
              <ImagePlus className="h-7 w-7 text-slate-400" />
              <span className="text-xs font-semibold text-slate-500">
                {t('wizard.pickSymbol')}
              </span>
            </>
          )}
        </button>

        {/* People & Optional Note */}
        <div className="flex-1 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <input
              type="text"
              value={card.label ?? ''}
              onChange={(e) =>
                onUpdateCard({ ...card, label: e.target.value || undefined })
              }
              placeholder={t('wizard.cardLabelPlaceholder')}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm focus:border-blue-600 focus:bg-white focus:outline-none"
            />
            {canRemove && (
              <button
                type="button"
                onClick={onRemoveCard}
                title={t('wizard.removeCard')}
                className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="min-h-14 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-2.5">
            {card.staffIds.length === 0 && card.clientIds.length === 0 ? (
              <p className="py-2 text-center text-xs text-slate-400">
                {t('wizard.dropHere')}
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {[...card.staffIds, ...card.clientIds].map((pid) => {
                  const person = peopleMap.get(pid);
                  if (!person) return null;
                  return (
                    <PersonAvatar
                      key={pid}
                      person={person}
                      size="sm"
                      onRemove={() => removePersonFromCard(pid)}
                    />
                  );
                })}
              </div>
            )}
          </div>

          {availableToAdd.length > 0 && (
            <div>
              <select
                value=""
                onChange={(e) => quickAssignPerson(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
              >
                <option value="">{t('wizard.quickAssignPerson')}</option>
                {availableToAdd.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.role === 'staff' ? t('common.staff') : t('common.clients')})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PlanningWizardPage() {
  const { t } = useTranslation();
  const { date: routeDate } = useParams<{ date: string }>();
  const navigate = useNavigate();

  const [boot, setBoot] = useState<BootstrapPayload | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [presentClientIds, setPresentClientIds] = useState<string[]>([]);
  const [presentStaffIds, setPresentStaffIds] = useState<string[]>([]);
  const [templateId, setTemplateId] = useState<string>('');
  const [slotEntries, setSlotEntries] = useState<Record<string, AssociationCard[]>>({});
  const [pickerTarget, setPickerTarget] = useState<{
    slotId: string;
    cardId: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } })
  );

  useEffect(() => {
    void (async () => {
      const data = await fetchBootstrap();
      setBoot(data);
      const activeTemplate = data.templates[0];
      const tplId = data.todayPlan?.templateId ?? activeTemplate?.id ?? '';
      setTemplateId(tplId);

      if (data.todayPlan && (!routeDate || routeDate === data.todayDate)) {
        setPresentClientIds(data.todayPlan.presentClientIds);
        setPresentStaffIds(data.todayPlan.presentStaffIds);
        setSlotEntries(data.todayPlan.slotEntries);
      } else {
        setPresentClientIds(
          data.people.filter((p) => p.role === 'client').map((p) => p.id)
        );
        setPresentStaffIds(
          data.people.filter((p) => p.role === 'staff').map((p) => p.id)
        );

        // Seed 1 default card per slot using fixedSymbolId if defined
        const initialEntries: Record<string, AssociationCard[]> = {};
        for (const slot of activeTemplate?.slots ?? []) {
          initialEntries[slot.id] = [
            {
              id: makeCardId(),
              symbols: slot.fixedSymbolId
                ? [{ symbolId: slot.fixedSymbolId, role: 'primary' }]
                : [],
              staffIds: [],
              clientIds: [],
            },
          ];
        }
        setSlotEntries(initialEntries);
      }
    })();
  }, [routeDate]);

  const targetDate = routeDate ?? boot?.todayDate ?? '';
  const activeTemplate = useMemo(
    () => boot?.templates.find((tpl) => tpl.id === templateId) ?? boot?.templates[0],
    [boot, templateId]
  );

  const symbolsById = useMemo(
    () => new Map((boot?.symbols ?? []).map((s) => [s.id, s])),
    [boot]
  );

  const presentPeople = useMemo(() => {
    if (!boot) return [];
    const presentSet = new Set([...presentStaffIds, ...presentClientIds]);
    return boot.people.filter((p) => presentSet.has(p.id));
  }, [boot, presentStaffIds, presentClientIds]);

  const assignedClientSet = useMemo(() => {
    const set = new Set<string>();
    for (const cards of Object.values(slotEntries)) {
      for (const card of cards) {
        for (const cid of card.clientIds) {
          set.add(cid);
        }
      }
    }
    return set;
  }, [slotEntries]);

  if (!boot || !activeTemplate) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-600">
        {t('common.loading')}
      </div>
    );
  }

  const toggleAttendance = (person: Person) => {
    if (person.role === 'client') {
      setPresentClientIds((prev) =>
        prev.includes(person.id)
          ? prev.filter((id) => id !== person.id)
          : [...prev, person.id]
      );
    } else {
      setPresentStaffIds((prev) =>
        prev.includes(person.id)
          ? prev.filter((id) => id !== person.id)
          : [...prev, person.id]
      );
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const person = event.active.data.current?.person as Person | undefined;
    const dropData = event.over?.data.current as
      | { slotId: string; cardId: string }
      | undefined;
    if (!person || !dropData) return;

    setSlotEntries((prev) => {
      const slotCards = prev[dropData.slotId] ?? [];
      return {
        ...prev,
        [dropData.slotId]: slotCards.map((c) => {
          if (c.id !== dropData.cardId) return c;
          if (person.role === 'staff') {
            if (c.staffIds.includes(person.id)) return c;
            return { ...c, staffIds: [...c.staffIds, person.id] };
          }
          if (c.clientIds.includes(person.id)) return c;
          return { ...c, clientIds: [...c.clientIds, person.id] };
        }),
      };
    });
  };

  const updateCard = (slotId: string, nextCard: AssociationCard) => {
    setSlotEntries((prev) => ({
      ...prev,
      [slotId]: (prev[slotId] ?? []).map((c) => (c.id === nextCard.id ? nextCard : c)),
    }));
  };

  const addCardToSlot = (slot: TemplateSlot) => {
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
  };

  const removeCardFromSlot = (slotId: string, cardId: string) => {
    setSlotEntries((prev) => ({
      ...prev,
      [slotId]: (prev[slotId] ?? []).filter((c) => c.id !== cardId),
    }));
  };

  const handlePublish = async () => {
    setSaving(true);
    try {
      const presentSet = new Set([...presentClientIds, ...presentStaffIds]);
      const cleanedEntries: Record<string, AssociationCard[]> = {};
      for (const [slotId, cards] of Object.entries(slotEntries)) {
        cleanedEntries[slotId] = cards.map((c) => ({
          ...c,
          staffIds: c.staffIds.filter((id) => presentSet.has(id)),
          clientIds: c.clientIds.filter((id) => presentSet.has(id)),
        }));
      }

      await saveDailyPlan(targetDate, {
        status: 'published',
        templateId: activeTemplate.id,
        presentClientIds,
        presentStaffIds,
        slotEntries: cleanedEntries,
        specialAppointments: [],
        confirmResetOverrides: true,
      });
      navigate('/admin');
    } finally {
      setSaving(false);
    }
  };

  const activePickerCard = pickerTarget
    ? (slotEntries[pickerTarget.slotId] ?? []).find((c) => c.id === pickerTarget.cardId)
    : undefined;

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <Link
              to="/admin"
              className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                {t('wizard.title', { date: targetDate })}
              </h1>
              <div className="flex gap-3 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className={step === 1 ? 'text-blue-600' : 'text-slate-400'}
                >
                  {t('wizard.stepAttendance')}
                </button>
                <span className="text-slate-300">→</span>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className={step === 2 ? 'text-blue-600' : 'text-slate-400'}
                >
                  {t('wizard.stepAssociations')}
                </button>
              </div>
            </div>
          </div>

          {step === 1 ? (
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 font-bold text-white hover:bg-blue-700"
            >
              <span>{t('common.next')}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handlePublish()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span>{saving ? t('wizard.saving') : t('wizard.publishPlan')}</span>
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        {step === 1 && (
          <div className="space-y-6 rounded-3xl border border-slate-200 bg-white p-8 shadow-xs">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">
                {t('wizard.attendancePrompt')}
              </h2>
              <p className="text-sm text-slate-500">{t('wizard.attendanceHint')}</p>
            </div>

            {boot.people.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-slate-500">
                {t('dashboard.noPeopleYet')}
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
                {boot.people.map((person) => {
                  const isPresent =
                    person.role === 'client'
                      ? presentClientIds.includes(person.id)
                      : presentStaffIds.includes(person.id);

                  return (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => toggleAttendance(person)}
                      className={`flex items-center justify-between rounded-2xl border-2 p-4 text-left transition ${
                        isPresent
                          ? 'border-emerald-500 bg-emerald-50/40'
                          : 'border-slate-200 bg-slate-100 opacity-55'
                      }`}
                    >
                      <PersonAvatar person={person} />
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                          isPresent
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-300 text-slate-700'
                        }`}
                      >
                        {isPresent && <Check className="h-3.5 w-3.5" />}
                        {isPresent ? t('wizard.present') : t('wizard.absent')}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
            <div className="space-y-6">
              {/* Sticky Draggable People Bar */}
              <div className="sticky top-20 z-10 rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-sm backdrop-blur-xs">
                <div className="mb-2 text-xs font-bold tracking-wider text-slate-500 uppercase">
                  {t('wizard.dragPoolTitle')}
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {presentPeople.map((person) => (
                    <DraggablePersonChip
                      key={person.id}
                      person={person}
                      unassignedWarning={
                        person.role === 'client' && !assignedClientSet.has(person.id)
                      }
                    />
                  ))}
                  {presentPeople.length === 0 && (
                    <span className="text-sm text-slate-400">
                      {t('dashboard.noPeopleYet')}
                    </span>
                  )}
                </div>
              </div>

              {/* Chronology Slots */}
              <div className="space-y-6">
                {activeTemplate.slots.map((slot) => {
                  const cards = slotEntries[slot.id] ?? [];
                  return (
                    <section
                      key={slot.id}
                      className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs"
                    >
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-extrabold text-blue-700">
                            {slot.startTime}
                            {slot.endTime ? ` – ${slot.endTime}` : ''}
                            {slot.timeLabel ? ` • ${slot.timeLabel}` : ''}
                          </div>
                          <h3 className="text-xl font-bold text-slate-900">{slot.title}</h3>
                        </div>

                        <button
                          type="button"
                          onClick={() => addCardToSlot(slot)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Plus className="h-4 w-4" />
                          <span>{t('wizard.addCard')}</span>
                        </button>
                      </div>

                      <div className="space-y-3">
                        {cards.map((card) => (
                          <DroppableAssociationCard
                            key={card.id}
                            slotId={slot.id}
                            card={card}
                            symbolsById={symbolsById}
                            presentPeople={presentPeople}
                            canRemove={cards.length > 1}
                            onPickSymbol={() =>
                              setPickerTarget({ slotId: slot.id, cardId: card.id })
                            }
                            onUpdateCard={(next) => updateCard(slot.id, next)}
                            onRemoveCard={() => removeCardFromSlot(slot.id, card.id)}
                          />
                        ))}
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>
          </DndContext>
        )}
      </main>

      {pickerTarget && activePickerCard && (
        <SymbolPickerModal
          symbols={boot.symbols}
          selectedSymbolId={
            activePickerCard.symbols.find((s) => s.role === 'primary')?.symbolId
          }
          onSelect={(sym) => {
            updateCard(pickerTarget.slotId, {
              ...activePickerCard,
              symbols: [{ symbolId: sym.id, role: 'primary' }],
            });
            setPickerTarget(null);
          }}
          onClose={() => setPickerTarget(null)}
        />
      )}
    </div>
  );
}
