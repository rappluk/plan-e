import {
  DEFAULT_DUTY_PICKER_CATEGORY,
  formatLocalizedDate,
  isClientEligibleForDuties,
  KNOWN_SYMBOL_CATEGORIES,
  type BootstrapPayload,
  type Duty,
  type DutyHistoryResponse,
  type Person,
  type SymbolItem,
  type SymbolReference,
} from '@plan-e/shared';
import {
  Ban,
  Check,
  History,
  ImagePlus,
  Minus,
  Pencil,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AdminHeader } from '../components/AdminHeader';
import { PersonAvatar } from '../components/PersonAvatar';
import { SymbolPickerModal } from '../components/SymbolPickerModal';
import {
  ConflictError,
  createDuty,
  deleteDuty,
  fetchBootstrap,
  fetchDutyHistory,
  updateDuty,
} from '../lib/api';

interface DutyFormState {
  name: string;
  description: string;
  symbolId: string | null;
  pickerCategory: string | null;
  assigneeCount: number;
  excludedClientIds: string[];
}

function emptyDutyForm(): DutyFormState {
  return {
    name: '',
    description: '',
    symbolId: 'sym-kitchen-duty',
    pickerCategory: DEFAULT_DUTY_PICKER_CATEGORY,
    assigneeCount: 1,
    excludedClientIds: [],
  };
}

function DutyFormFields({
  value,
  clients,
  symbolsById,
  availableCategories,
  onChange,
  onOpenSymbolPicker,
}: {
  value: DutyFormState;
  clients: Person[];
  symbolsById: Map<string, SymbolItem>;
  availableCategories: string[];
  onChange: (next: DutyFormState) => void;
  onOpenSymbolPicker: () => void;
}) {
  const { t } = useTranslation();
  const selectedSym = value.symbolId ? symbolsById.get(value.symbolId) : undefined;

  const toggleExcluded = (clientId: string) => {
    const exists = value.excludedClientIds.includes(clientId);
    onChange({
      ...value,
      excludedClientIds: exists
        ? value.excludedClientIds.filter((id) => id !== clientId)
        : [...value.excludedClientIds, clientId],
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <button
          type="button"
          onClick={onOpenSymbolPicker}
          className="flex h-32 w-full shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-2 text-center transition hover:border-teal-500 hover:bg-teal-50 sm:w-36"
        >
          {selectedSym ? (
            <>
              <img
                src={selectedSym.imageUrl}
                alt={selectedSym.label}
                className="h-20 w-20 object-contain"
              />
              <span className="line-clamp-1 text-xs font-black text-slate-800">
                {selectedSym.label}
              </span>
            </>
          ) : (
            <>
              <ImagePlus className="h-8 w-8 text-slate-400" />
              <span className="text-xs font-bold text-slate-600">
                {t('wizard.pickSymbol')}
              </span>
            </>
          )}
        </button>

        <div className="flex-1 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-extrabold text-slate-700">
              {t('duties.nameLabel')}
            </label>
            <input
              type="text"
              required
              value={value.name}
              onChange={(e) => onChange({ ...value, name: e.target.value })}
              placeholder={t('duties.namePlaceholder')}
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-base font-semibold focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-extrabold text-slate-700">
              {t('duties.descriptionLabel')}
            </label>
            <input
              type="text"
              maxLength={240}
              value={value.description}
              onChange={(e) => onChange({ ...value, description: e.target.value })}
              placeholder={t('duties.descriptionPlaceholder')}
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold focus:border-teal-600 focus:outline-none"
            />
            <p className="text-xs text-slate-500">{t('duties.descriptionHelp')}</p>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-extrabold text-slate-700">
              {t('duties.pickerCategoryLabel')}
            </label>
            <select
              value={value.pickerCategory ?? ''}
              onChange={(e) =>
                onChange({
                  ...value,
                  pickerCategory: e.target.value || null,
                })
              }
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
            >
              <option value="">{t('symbolPicker.allOverviewOption')}</option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {t('symbolPicker.directCategoryPrefix')}{' '}
                  {t(`symbolPicker.categories.${cat}`, cat)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-extrabold text-slate-700">
              {t('duties.assigneeCountLabel')}
            </span>
            <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...value,
                    assigneeCount: Math.max(1, value.assigneeCount - 1),
                  })
                }
                disabled={value.assigneeCount <= 1}
                aria-label={t('duties.decreaseCount')}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-slate-700 shadow-2xs transition hover:bg-slate-100 disabled:opacity-40"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="min-w-8 text-center text-lg font-black text-slate-900 tabular-nums">
                {value.assigneeCount}
              </span>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...value,
                    assigneeCount: Math.min(20, value.assigneeCount + 1),
                  })
                }
                disabled={value.assigneeCount >= 20}
                aria-label={t('duties.increaseCount')}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-slate-700 shadow-2xs transition hover:bg-slate-100 disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <div className="space-y-1">
          <span className="block text-sm font-extrabold text-slate-700">
            {t('duties.excludedClientsLabel')}
          </span>
          <p className="text-xs text-slate-500">
            {t('duties.excludedClientsHint')
              .split(/(\*\*[^*]+\*\*)/g)
              .map((part, idx) =>
                part.startsWith('**') && part.endsWith('**') ? (
                  <strong key={idx} className="font-bold text-slate-700">
                    {part.slice(2, -2)}
                  </strong>
                ) : (
                  <span key={idx}>{part}</span>
                )
              )}
          </p>
        </div>
        {clients.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">
            {t('people.noClientsYet')}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
            {clients.map((client) => {
              const excluded = value.excludedClientIds.includes(client.id);
              return (
                <button
                  key={client.id}
                  type="button"
                  onClick={() => toggleExcluded(client.id)}
                  className={`flex flex-col items-center gap-1 rounded-2xl p-1.5 transition ${
                    excluded
                      ? 'bg-rose-100/80 opacity-85 ring-2 ring-rose-500'
                      : 'bg-emerald-50/70 ring-1 ring-emerald-200 hover:bg-emerald-50'
                  }`}
                >
                  <div className={`relative ${excluded ? 'grayscale' : ''}`}>
                    <PersonAvatar person={client} size="sm" />
                    {!excluded && (
                      <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white shadow-xs ring-2 ring-white">
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-extrabold ${
                      excluded
                        ? 'border-rose-600 bg-rose-600 text-white'
                        : 'border-emerald-200 bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {excluded ? (
                      <Ban className="h-3 w-3" />
                    ) : (
                      <Check className="h-3 w-3 stroke-[2.5]" />
                    )}
                    {excluded ? t('duties.excludedBadge') : t('duties.eligibleBadge')}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function DutiesSetupPage() {
  const { t, i18n } = useTranslation();
  const [boot, setBoot] = useState<BootstrapPayload | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [createForm, setCreateForm] = useState<DutyFormState>(emptyDutyForm);
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<DutyFormState | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [pickerFor, setPickerFor] = useState<'create' | 'edit' | null>(null);

  const [deleteErrorById, setDeleteErrorById] = useState<
    Record<string, { message: string; references?: SymbolReference[] }>
  >({});

  const [openHistoryId, setOpenHistoryId] = useState<string | null>(null);
  const [historyByDutyId, setHistoryByDutyId] = useState<
    Record<string, DutyHistoryResponse>
  >({});
  const [loadingHistoryId, setLoadingHistoryId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetchBootstrap();
    setBoot(res);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const clients = useMemo(
    () => (boot?.people ?? []).filter((p) => p.role === 'client'),
    [boot]
  );
  const eligibleClients = useMemo(
    () => clients.filter((c) => isClientEligibleForDuties(c)),
    [clients]
  );
  const clientsById = useMemo(
    () => new Map(clients.map((c) => [c.id, c])),
    [clients]
  );
  const symbolsById = useMemo(
    () => new Map((boot?.symbols ?? []).map((s) => [s.id, s])),
    [boot]
  );
  const availablePickerCategories = useMemo(() => {
    const fromSymbols = (boot?.symbols ?? []).map((s) => s.category);
    return Array.from(new Set([...KNOWN_SYMBOL_CATEGORIES, ...fromSymbols]));
  }, [boot?.symbols]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.name.trim() || creating) return;
    setCreating(true);
    try {
      await createDuty({
        name: createForm.name.trim(),
        description: createForm.description.trim() || null,
        symbolId: createForm.symbolId,
        pickerCategory: createForm.pickerCategory,
        assigneeCount: createForm.assigneeCount,
        excludedClientIds: createForm.excludedClientIds,
      });
      setCreateForm(emptyDutyForm());
      setAddModalOpen(false);
      await load();
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (duty: Duty) => {
    setEditingId(duty.id);
    setEditForm({
      name: duty.name,
      description: duty.description ?? '',
      symbolId: duty.symbolId,
      pickerCategory: duty.pickerCategory ?? null,
      assigneeCount: duty.assigneeCount,
      excludedClientIds: duty.excludedClientIds,
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editForm || !editForm.name.trim() || savingEdit) return;
    setSavingEdit(true);
    try {
      await updateDuty(editingId, {
        name: editForm.name.trim(),
        description: editForm.description.trim() || null,
        symbolId: editForm.symbolId,
        pickerCategory: editForm.pickerCategory,
        assigneeCount: editForm.assigneeCount,
        excludedClientIds: editForm.excludedClientIds,
      });
      setEditingId(null);
      setEditForm(null);
      await load();
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (dutyId: string) => {
    setDeleteErrorById((prev) => {
      const next = { ...prev };
      delete next[dutyId];
      return next;
    });
    try {
      await deleteDuty(dutyId);
      await load();
    } catch (err) {
      if (err instanceof ConflictError) {
        setDeleteErrorById((prev) => ({
          ...prev,
          [dutyId]: {
            message: t('duties.inUseError'),
            references: err.references,
          },
        }));
      } else {
        setDeleteErrorById((prev) => ({
          ...prev,
          [dutyId]: {
            message: err instanceof Error ? err.message : String(err),
          },
        }));
      }
    }
  };

  const toggleHistory = async (dutyId: string) => {
    if (openHistoryId === dutyId) {
      setOpenHistoryId(null);
      return;
    }
    setOpenHistoryId(dutyId);
    setLoadingHistoryId(dutyId);
    try {
      const hist = await fetchDutyHistory(dutyId);
      setHistoryByDutyId((prev) => ({ ...prev, [dutyId]: hist }));
    } finally {
      setLoadingHistoryId(null);
    }
  };

  if (!boot) {
    return (
      <div className="flex h-dvh items-center justify-center text-slate-600">
        {t('common.loading')}
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-50">
      <AdminHeader
        title={t('duties.pageTitle')}
        subtitle={t('duties.pageSubtitle')}
        backTo="/admin/people-duties"
        backLabel={t('dashboard.backToPeopleDuties')}
      />

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        <main className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        {/* Big Popup Add Button */}
        <button
          type="button"
          onClick={() => setAddModalOpen(true)}
          className="group flex min-h-[100px] w-full items-center justify-center gap-4 rounded-3xl border-3 border-dashed border-teal-300 bg-teal-50/60 px-6 py-5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-teal-500 hover:bg-teal-50 hover:shadow-md"
        >
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-sm transition group-hover:scale-105">
            <Plus className="h-7 w-7" />
          </div>
          <div className="min-w-0">
            <div className="text-lg font-black text-slate-900 sm:text-xl">
              {t('duties.createTitle')}
            </div>
            <div className="text-sm font-medium text-slate-600">
              {t('duties.createTileDesc')}
            </div>
          </div>
        </button>

        {/* Existing Duties List */}
        <section className="space-y-4">
          {boot.duties.length === 0 ? (
            <div className="rounded-3xl border-2 border-dashed border-slate-200 bg-white p-10 text-center text-slate-500">
              {t('duties.noDutiesYet')}
            </div>
          ) : (
            boot.duties.map((duty) => {
              const sym = duty.symbolId ? symbolsById.get(duty.symbolId) : undefined;
              const isEditing = editingId === duty.id && editForm !== null;
              const deleteErr = deleteErrorById[duty.id];
              const isHistoryOpen = openHistoryId === duty.id;
              const history = historyByDutyId[duty.id];

              return (
                <div
                  key={duty.id}
                  className="rounded-3xl border-2 border-slate-200 bg-white p-6 shadow-xs"
                >
                  {isEditing && editForm ? (
                    <form
                      onSubmit={(e) => void handleSaveEdit(e)}
                      className="space-y-5"
                    >
                      <DutyFormFields
                        value={editForm}
                        clients={eligibleClients}
                        symbolsById={symbolsById}
                        availableCategories={availablePickerCategories}
                        onChange={setEditForm}
                        onOpenSymbolPicker={() => setPickerFor('edit')}
                      />
                      <div className="flex flex-wrap justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditForm(null);
                          }}
                          className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
                        >
                          {t('common.cancel')}
                        </button>
                        <button
                          type="submit"
                          disabled={savingEdit || !editForm.name.trim()}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-5 py-2 text-sm font-extrabold text-white hover:bg-teal-700 disabled:opacity-50"
                        >
                          <Check className="h-4 w-4" />
                          <span>{t('common.save')}</span>
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-4">
                          <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl border-2 border-teal-200 bg-teal-50/50 p-2">
                            {sym ? (
                              <img
                                src={sym.imageUrl}
                                alt={sym.label}
                                className="h-20 w-20 object-contain"
                              />
                            ) : (
                              <Users className="h-10 w-10 text-teal-600" />
                            )}
                          </div>
                          <div className="space-y-1.5">
                            <h3 className="text-2xl font-black text-slate-900">
                              {duty.name}
                            </h3>
                            {duty.description && (
                              <p className="text-sm font-medium text-slate-600">
                                {duty.description}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1 rounded-full bg-teal-100 px-3 py-0.5 text-xs font-extrabold text-teal-900">
                                <Users className="h-3.5 w-3.5" />
                                {t('duties.capacityBadge', {
                                  count: duty.assigneeCount,
                                })}
                              </span>
                              {duty.excludedClientIds.length > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-3 py-0.5 text-xs font-extrabold text-rose-800">
                                  <Ban className="h-3.5 w-3.5" />
                                  {t('duties.excludedCountBadge', {
                                    count: duty.excludedClientIds.length,
                                  })}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void toggleHistory(duty.id)}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-bold transition ${
                              isHistoryOpen
                                ? 'border-teal-500 bg-teal-50 text-teal-800'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <History className="h-4 w-4" />
                            <span>{t('duties.historyButton')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(duty)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
                          >
                            <Pencil className="h-4 w-4" />
                            <span>{t('wizard.editStep')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(duty.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-bold text-rose-700 hover:bg-rose-100"
                          >
                            <Trash2 className="h-4 w-4" />
                            <span>{t('common.delete')}</span>
                          </button>
                        </div>
                      </div>

                      {duty.excludedClientIds.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-rose-100 bg-rose-50/50 p-3">
                          <span className="text-xs font-extrabold tracking-wider text-rose-800 uppercase">
                            {t('duties.excludedClientsLabel')}:
                          </span>
                          {duty.excludedClientIds.map((cid) => {
                            const client = clientsById.get(cid);
                            if (!client) return null;
                            return (
                              <span
                                key={cid}
                                className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-bold text-slate-700 ring-1 ring-rose-200"
                              >
                                {client.name}
                              </span>
                            );
                          })}
                        </div>
                      )}

                      {deleteErr && (
                        <div className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800">
                          <div>{deleteErr.message}</div>
                          {deleteErr.references && deleteErr.references.length > 0 && (
                            <div className="mt-1 text-xs font-semibold text-rose-700">
                              {deleteErr.references.map((r) => r.label).join(', ')}
                            </div>
                          )}
                        </div>
                      )}

                      {isHistoryOpen && (
                        <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                          {loadingHistoryId === duty.id ? (
                            <div className="text-sm text-slate-500">
                              {t('common.loading')}
                            </div>
                          ) : history ? (
                            <>
                              <div>
                                <div className="mb-2 text-xs font-extrabold tracking-wider text-slate-500 uppercase">
                                  {t('duties.lastAssignedPerClient')}
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {clients.map((client) => {
                                    const lastDate =
                                      history.lastAssignedByClientId[client.id] ?? null;
                                    const isExcluded =
                                      duty.excludedClientIds.includes(client.id);
                                    return (
                                      <div
                                        key={client.id}
                                        className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 bg-white p-2"
                                      >
                                        <PersonAvatar person={client} size="sm" />
                                        <span className="text-[11px] font-bold text-slate-600 tabular-nums">
                                          {isExcluded
                                            ? t('duties.excludedBadge')
                                            : lastDate
                                              ? formatLocalizedDate(lastDate, i18n.language)
                                              : t('duties.neverDone')}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>

                              <div>
                                <div className="mb-2 text-xs font-extrabold tracking-wider text-slate-500 uppercase">
                                  {t('duties.recentHistoryTitle')}
                                </div>
                                {history.recentAssignments.length === 0 ? (
                                  <div className="text-sm text-slate-500">
                                    {t('duties.noHistoryYet')}
                                  </div>
                                ) : (
                                  <div className="flex flex-wrap gap-2">
                                    {history.recentAssignments.slice(0, 14).map((rec) => (
                                      <span
                                        key={rec.id}
                                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 tabular-nums"
                                      >
                                        {formatLocalizedDate(rec.date, i18n.language)}:{' '}
                                        {clientsById.get(rec.clientId)?.name ??
                                          t('common.unknownPerson')}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </>
                          ) : null}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
        </main>
      </div>

      {addModalOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!creating) setAddModalOpen(false);
          }}
        >
          <form
            onSubmit={(e) => void handleCreate(e)}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90dvh] w-[90vw] max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600 text-white">
                  <Plus className="h-5 w-5" />
                </div>
                <h3 className="text-lg font-black text-slate-900">
                  {t('duties.createTitle')}
                </h3>
              </div>
              <button
                type="button"
                disabled={creating}
                onClick={() => setAddModalOpen(false)}
                className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
                aria-label={t('common.cancel')}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              <DutyFormFields
                value={createForm}
                clients={eligibleClients}
                symbolsById={symbolsById}
                availableCategories={availablePickerCategories}
                onChange={setCreateForm}
                onOpenSymbolPicker={() => setPickerFor('create')}
              />
            </div>

            <div className="flex flex-wrap justify-end gap-3 border-t border-slate-200 px-6 py-4">
              <button
                type="button"
                disabled={creating}
                onClick={() => setAddModalOpen(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={creating || !createForm.name.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2 text-sm font-extrabold text-white shadow-xs transition hover:bg-teal-700 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>{t('duties.createButton')}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {pickerFor && (
        <SymbolPickerModal
          symbols={boot.symbols}
          libraries={boot.libraries}
          usageStats={boot.symbolUsage}
          slotType="duty"
          initialCategory={
            pickerFor === 'create'
              ? createForm.pickerCategory
              : editForm
                ? editForm.pickerCategory
                : DEFAULT_DUTY_PICKER_CATEGORY
          }
          selectedSymbolId={
            pickerFor === 'create'
              ? createForm.symbolId ?? undefined
              : editForm?.symbolId ?? undefined
          }
          onSymbolCreated={(sym) => {
            setBoot((prev) =>
              prev ? { ...prev, symbols: [...prev.symbols, sym] } : prev
            );
          }}
          onUsageRecorded={(nextStats) => {
            setBoot((prev) =>
              prev ? { ...prev, symbolUsage: nextStats } : prev
            );
          }}
          onSelect={(sym) => {
            if (pickerFor === 'create') {
              setCreateForm((prev) => ({ ...prev, symbolId: sym.id }));
            } else if (pickerFor === 'edit') {
              setEditForm((prev) => (prev ? { ...prev, symbolId: sym.id } : prev));
            }
            setPickerFor(null);
          }}
          onClose={() => setPickerFor(null)}
        />
      )}
    </div>
  );
}
