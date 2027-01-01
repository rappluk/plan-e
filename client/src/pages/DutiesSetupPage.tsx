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
  ChevronDown,
  ChevronUp,
  History,
  ImagePlus,
  Minus,
  Pencil,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AdminHeader } from '../components/AdminHeader';
import { PersonAvatar } from '../components/PersonAvatar';
import { SymbolPickerModal } from '../components/SymbolPickerModal';
import {
  Button,
  Card,
  ConfirmDialog,
  FormField,
  ModalShell,
  NoticeBanner,
  SelectField,
  TextInput,
} from '../components/ui';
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
    symbolId: null,
    pickerCategory: DEFAULT_DUTY_PICKER_CATEGORY,
    assigneeCount: 1,
    excludedClientIds: [],
  };
}

function DutyHistoryPanel({
  duty,
  clients,
  clientsById,
  history,
  loading,
}: {
  duty: Duty;
  clients: Person[];
  clientsById: Map<string, Person>;
  history: DutyHistoryResponse | undefined;
  loading: boolean;
}) {
  const { t, i18n } = useTranslation();

  if (loading) {
    return (
      <div className="py-3 text-[13.5px] font-medium text-[var(--ink-muted)]">
        {t('common.loading')}
      </div>
    );
  }

  if (!history) return null;

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-2 text-[11px] font-extrabold tracking-[0.08em] text-[var(--ink-muted)] uppercase">
          {t('duties.lastAssignedPerClient')}
        </div>
        <div className="flex flex-wrap gap-2.5">
          {clients.map((client) => {
            const lastDate = history.lastAssignedByClientId[client.id] ?? null;
            const isExcluded = duty.excludedClientIds.includes(client.id);
            const isAdjacent = client.presenceMode === 'adjacent';
            return (
              <div
                key={client.id}
                className={`flex flex-col items-center gap-1.5 rounded-[12px] border-[1.5px] p-2 shadow-[0_2px_0_#D4C8B3] ${
                  isExcluded
                    ? 'border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)]/70'
                    : 'border-[var(--border-default)] bg-[var(--bg-card)]'
                }`}
              >
                <div className={isExcluded ? 'opacity-75 grayscale' : ''}>
                  <PersonAvatar person={client} size="sm" />
                </div>
                {isAdjacent && (
                  <span className="rounded-[7px] border border-[var(--accent-endsday-border)] bg-[var(--accent-endsday-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-endsday)]">
                    {t('people.clientModeAdjacentBadge')}
                  </span>
                )}
                {isExcluded ? (
                  <span className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--sem-danger-deep)] bg-[var(--sem-danger)] px-2 py-0.5 text-[11px] font-extrabold text-[#FFFDF8]">
                    <Ban className="h-3 w-3" aria-hidden="true" />
                    {t('duties.excludedBadge')}
                  </span>
                ) : (
                  <span className="font-mono tabular-nums text-[11px] font-semibold text-[var(--ink-secondary)]">
                    {lastDate
                      ? formatLocalizedDate(lastDate, i18n.language)
                      : t('duties.neverDone')}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <div className="mb-2 text-[11px] font-extrabold tracking-[0.08em] text-[var(--ink-muted)] uppercase">
          {t('duties.recentHistoryTitle')}
        </div>
        {history.recentAssignments.length === 0 ? (
          <div className="text-[13.5px] font-medium text-[var(--ink-muted)]">
            {t('duties.noHistoryYet')}
          </div>
        ) : (
          <div className="overflow-hidden rounded-[12px] border-[1.5px] border-[var(--border-default)] bg-[var(--bg-card)]">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-well)] text-[11px] font-extrabold tracking-[0.06em] text-[var(--ink-secondary)] uppercase">
                  <th className="px-3.5 py-2">Datum</th>
                  <th className="px-3.5 py-2">Klient</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {history.recentAssignments.slice(0, 14).map((rec) => (
                  <tr key={rec.id} className="hover:bg-[var(--bg-card-sub)]/60">
                    <td className="font-mono tabular-nums px-3.5 py-2 font-semibold text-[var(--ink-secondary)]">
                      {formatLocalizedDate(rec.date, i18n.language)}
                    </td>
                    <td className="px-3.5 py-2 font-bold text-[var(--ink-primary)]">
                      {clientsById.get(rec.clientId)?.name ?? t('common.unknownPerson')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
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
  const fieldIdPrefix = useId();
  const nameInputId = `${fieldIdPrefix}-name`;
  const descInputId = `${fieldIdPrefix}-desc`;
  const categorySelectId = `${fieldIdPrefix}-category`;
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
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        {/* Square Laminated SymbolTile Picker Trigger */}
        <button
          type="button"
          onClick={onOpenSymbolPicker}
          className="flex aspect-square h-32 w-32 shrink-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[12px] border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] p-2.5 text-center shadow-[0_2px_0_#D4C8B3] transition-colors hover:border-[var(--brand-petrol)] hover:bg-[var(--brand-petrol-soft)]/40"
        >
          {selectedSym ? (
            <>
              <img
                src={selectedSym.imageUrl}
                alt={value.name.trim() || selectedSym.label}
                className="h-20 w-20 object-contain"
              />
              <span className="line-clamp-1 text-[12px] font-bold text-[var(--ink-primary)]">
                {value.name.trim() || selectedSym.label}
              </span>
            </>
          ) : (
            <>
              <ImagePlus className="h-8 w-8 text-[var(--ink-muted)]" />
              <span className="text-[12px] font-bold text-[var(--ink-secondary)]">
                {t('wizard.pickSymbol')}
              </span>
            </>
          )}
        </button>

        <div className="flex-1 space-y-4">
          <FormField label={t('duties.nameLabel')} htmlFor={nameInputId} required>
            <TextInput
              id={nameInputId}
              required
              autoFocus
              value={value.name}
              onChange={(e) => onChange({ ...value, name: e.target.value })}
              placeholder={t('duties.namePlaceholder')}
            />
          </FormField>

          <FormField
            label={t('duties.descriptionLabel')}
            htmlFor={descInputId}
            hint={t('duties.descriptionHelp')}
          >
            <TextInput
              id={descInputId}
              maxLength={240}
              value={value.description}
              onChange={(e) => onChange({ ...value, description: e.target.value })}
              placeholder={t('duties.descriptionPlaceholder')}
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('duties.pickerCategoryLabel')} htmlFor={categorySelectId}>
              <SelectField
                id={categorySelectId}
                value={value.pickerCategory ?? ''}
                onChange={(e) =>
                  onChange({
                    ...value,
                    pickerCategory: e.target.value || null,
                  })
                }
              >
                <option value="">{t('symbolPicker.allOverviewOption')}</option>
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {t('symbolPicker.directCategoryPrefix')}{' '}
                    {t(`symbolPicker.categories.${cat}`, cat)}
                  </option>
                ))}
              </SelectField>
            </FormField>

            <FormField label={t('duties.assigneeCountLabel')}>
              <div className="inline-flex min-h-[44px] w-fit items-center gap-2 rounded-[12px] border-[1.5px] border-[#D7CCB7] bg-[var(--bg-well)] p-1">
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
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--ink-primary)] shadow-[0_1.5px_0_#CFC2AB] transition-colors hover:bg-[var(--bg-card-sub)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="font-mono tabular-nums min-w-9 text-center text-[17px] font-semibold text-[var(--ink-primary)]">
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
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--ink-primary)] shadow-[0_1.5px_0_#CFC2AB] transition-colors hover:bg-[var(--bg-card-sub)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </FormField>
          </div>
        </div>
      </div>

      {/* Client Eligibility Toggles */}
      <div className="space-y-3">
        <div className="text-[13.5px] font-bold text-[var(--ink-primary)]">
          {t('duties.excludedClientsLabel')}
        </div>

        <NoticeBanner tone="info">
          {t('duties.excludedClientsHint')
            .split(/(\*\*[^*]+\*\*)/g)
            .map((part, idx) =>
              part.startsWith('**') && part.endsWith('**') ? (
                <strong key={idx} className="font-extrabold">
                  {part.slice(2, -2)}
                </strong>
              ) : (
                <span key={idx}>{part}</span>
              )
            )}
        </NoticeBanner>

        {clients.length === 0 ? (
          <Card
            variant="dashed"
            padding="sm"
            className="text-center text-[14px] font-medium text-[var(--ink-muted)]"
          >
            {t('people.noClientsYet')}
          </Card>
        ) : (
          <Card variant="well" padding="sm" className="flex flex-wrap gap-2.5">
            {clients.map((client) => {
              const excluded = value.excludedClientIds.includes(client.id);
              return (
                <button
                  key={client.id}
                  type="button"
                  aria-pressed={!excluded}
                  aria-label={`${client.name}: ${
                    excluded ? t('duties.excludedBadge') : t('duties.eligibleBadge')
                  }`}
                  onClick={() => toggleExcluded(client.id)}
                  className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-[14px] border-[1.5px] p-2 transition-all ${
                    excluded
                      ? 'border-[var(--sem-danger-border)] bg-[var(--bg-well)]/45 opacity-80 hover:opacity-100'
                      : 'border-[var(--sem-success-border)] bg-[var(--sem-success-soft)] hover:border-[var(--sem-success)]'
                  }`}
                >
                  <div className={`relative ${excluded ? 'opacity-60 grayscale' : ''}`} aria-hidden="true">
                    <PersonAvatar person={client} size="sm" />
                    {!excluded && (
                      <span className="absolute -top-1.5 -left-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--sem-success)] text-[#FFFDF8] shadow-xs ring-2 ring-[#FFFFFF]">
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <span
                    aria-hidden="true"
                    className={`inline-flex items-center gap-1 rounded-[8px] border px-2 py-0.5 text-[11px] font-extrabold ${
                      excluded
                        ? 'border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] text-[var(--sem-danger-deep)]'
                        : 'border-transparent bg-[var(--sem-success)] text-[#FFFDF8]'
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
          </Card>
        )}
      </div>
    </div>
  );
}

export function DutiesSetupPage() {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === 'en';
  const [boot, setBoot] = useState<BootstrapPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [createForm, setCreateForm] = useState<DutyFormState>(emptyDutyForm);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<DutyFormState | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editModalHistoryOpen, setEditModalHistoryOpen] = useState(false);

  const [pickerFor, setPickerFor] = useState<'create' | 'edit' | null>(null);

  const [pendingDeleteDuty, setPendingDeleteDuty] = useState<Duty | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteErrorById, setDeleteErrorById] = useState<
    Record<string, { message: string; references?: SymbolReference[] }>
  >({});

  const [openHistoryId, setOpenHistoryId] = useState<string | null>(null);
  const [historyByDutyId, setHistoryByDutyId] = useState<
    Record<string, DutyHistoryResponse>
  >({});
  const [historyErrorByDutyId, setHistoryErrorByDutyId] = useState<
    Record<string, string>
  >({});
  const [loadingHistoryId, setLoadingHistoryId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetchBootstrap();
      setBoot(res);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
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
    const fromMeta = (boot?.symbolCategories ?? []).map((c) => c.category);
    const fromSymbols = (boot?.symbols ?? []).map((s) => s.category);
    return Array.from(new Set([...KNOWN_SYMBOL_CATEGORIES, ...fromMeta, ...fromSymbols]));
  }, [boot?.symbolCategories, boot?.symbols]);

  const editingDuty = useMemo(
    () => (boot?.duties ?? []).find((d) => d.id === editingId) ?? null,
    [boot?.duties, editingId]
  );

  const ensureHistoryLoaded = useCallback(async (dutyId: string) => {
    setLoadingHistoryId(dutyId);
    setHistoryErrorByDutyId((prev) => {
      if (!prev[dutyId]) return prev;
      const next = { ...prev };
      delete next[dutyId];
      return next;
    });
    try {
      const hist = await fetchDutyHistory(dutyId);
      setHistoryByDutyId((prev) => ({ ...prev, [dutyId]: hist }));
    } catch (err) {
      setHistoryErrorByDutyId((prev) => ({
        ...prev,
        [dutyId]: err instanceof Error ? err.message : String(err),
      }));
    } finally {
      setLoadingHistoryId(null);
    }
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.name.trim() || creating) return;
    setCreating(true);
    setCreateError(null);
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
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : String(err));
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (duty: Duty) => {
    setEditingId(duty.id);
    setEditError(null);
    setEditModalHistoryOpen(false);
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
    setEditError(null);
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
    } catch (err) {
      setEditError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (dutyId: string) => {
    setDeleting(true);
    setDeleteErrorById((prev) => {
      const next = { ...prev };
      delete next[dutyId];
      return next;
    });
    try {
      await deleteDuty(dutyId);
      setPendingDeleteDuty(null);
      await load();
    } catch (err) {
      setPendingDeleteDuty(null);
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
    } finally {
      setDeleting(false);
    }
  };

  const toggleHistory = async (dutyId: string) => {
    if (openHistoryId === dutyId) {
      setOpenHistoryId(null);
      return;
    }
    setOpenHistoryId(dutyId);
    await ensureHistoryLoaded(dutyId);
  };

  const toggleEditModalHistory = async (dutyId: string) => {
    const next = !editModalHistoryOpen;
    setEditModalHistoryOpen(next);
    if (next && !historyByDutyId[dutyId]) {
      await ensureHistoryLoaded(dutyId);
    }
  };

  if (!boot) {
    return (
      <div className="bg-magnet-dots flex h-dvh flex-col overflow-hidden">
        <AdminHeader
          title={t('duties.pageTitle')}
          subtitle={t('duties.pageSubtitle')}
          backTo="/admin/people-duties"
          backLabel={t('dashboard.backToPeopleDuties')}
        />
        <div className="flex flex-1 items-center justify-center p-5 text-[15px] font-semibold text-[var(--ink-secondary)]">
          {loadError ? (
            <div className="w-full max-w-md space-y-4">
              <NoticeBanner tone="danger">{loadError}</NoticeBanner>
              <div className="flex justify-center">
                <Button variant="primary" onClick={() => void load()}>
                  Erneut versuchen
                </Button>
              </div>
            </div>
          ) : (
            t('common.loading')
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-magnet-dots flex h-dvh flex-col overflow-hidden">
      <AdminHeader
        title={t('duties.pageTitle')}
        subtitle={t('duties.pageSubtitle')}
        backTo="/admin/people-duties"
        backLabel={t('dashboard.backToPeopleDuties')}
      />

      <div className="pe-scroll min-h-0 flex-1 overscroll-y-contain">
        <main className="mx-auto max-w-5xl space-y-6 px-5 py-7 sm:px-6 sm:py-8">
          {/* Top Header Row */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <h2 className="font-display text-[26px] sm:text-[30px] font-semibold leading-[1.16] tracking-[-0.02em] text-[var(--ink-primary)]">
                {t('duties.createTitle')}
              </h2>
              <p className="mt-1 text-[14.5px] font-medium leading-[1.45] text-[var(--ink-secondary)]">
                {t('duties.createTileDesc')}
              </p>
            </div>

            <Button
              variant="primary"
              size="lg"
              iconLeft={<Plus className="h-5 w-5" />}
              onClick={() => {
                setCreateError(null);
                setAddModalOpen(true);
              }}
              className="shrink-0"
            >
              {t('duties.createButton')}
            </Button>
          </div>

          {loadError && (
            <NoticeBanner
              tone="danger"
              action={
                <Button variant="secondary" size="sm" onClick={() => void load()}>
                  Erneut versuchen
                </Button>
              }
            >
              {loadError}
            </NoticeBanner>
          )}

          {/* Stacked Paper Card List */}
          <section className="space-y-4">
            {boot.duties.length === 0 ? (
              <Card
                variant="dashed"
                padding="md"
                className="py-12 text-center text-[15px] font-semibold text-[var(--ink-muted)]"
              >
                {t('duties.noDutiesYet')}
              </Card>
            ) : (
              boot.duties.map((duty) => {
                const sym = duty.symbolId ? symbolsById.get(duty.symbolId) : undefined;
                const deleteErr = deleteErrorById[duty.id];
                const isHistoryOpen = openHistoryId === duty.id;
                const history = historyByDutyId[duty.id];

                return (
                  <Card key={duty.id} variant="paper" padding="md" className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex min-w-[240px] flex-1 items-center gap-4">
                        {/* Square Laminated SymbolTile */}
                        <div className="flex aspect-square h-20 w-20 shrink-0 items-center justify-center rounded-[12px] border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] p-2 shadow-[0_2px_0_#D4C8B3]">
                          {sym ? (
                            <img
                              src={sym.imageUrl}
                              alt={duty.name.trim() || sym.label}
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <Users className="h-9 w-9 text-[var(--role-due)]" />
                          )}
                        </div>

                        <div className="min-w-0 space-y-1">
                          <h3 className="font-display text-[21px] sm:text-[23px] font-semibold leading-tight tracking-[-0.015em] text-[var(--ink-primary)]">
                            {duty.name}
                          </h3>
                          {duty.description && (
                            <p className="text-[14px] font-medium leading-snug text-[var(--ink-secondary)]">
                              {duty.description}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <span className="font-mono tabular-nums inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--role-due-border)] bg-[var(--role-due-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--role-due-deep)]">
                              <Users className="h-3.5 w-3.5" />
                              {isEn
                                ? duty.assigneeCount === 1
                                  ? '1 client'
                                  : `${duty.assigneeCount} clients`
                                : duty.assigneeCount === 1
                                  ? '1 Klient'
                                  : `${duty.assigneeCount} Klienten`}
                            </span>
                            {duty.excludedClientIds.length > 0 && (
                              <span className="font-mono tabular-nums inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--sem-danger-deep)]">
                                <Ban className="h-3.5 w-3.5" />
                                {t('duties.excludedCountBadge', {
                                  count: duty.excludedClientIds.length,
                                })}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Equal-height External Action Buttons */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                          variant="ghost"
                          size="md"
                          iconLeft={<History className="h-4 w-4" />}
                          iconRight={
                            isHistoryOpen ? (
                              <ChevronUp className="h-4 w-4" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )
                          }
                          onClick={() => void toggleHistory(duty.id)}
                        >
                          {t('duties.historyButton')}
                        </Button>
                        <Button
                          variant="secondary"
                          size="md"
                          iconLeft={<Pencil className="h-4 w-4" />}
                          onClick={() => startEdit(duty)}
                        >
                          {isEn ? 'Edit' : 'Bearbeiten'}
                        </Button>
                        <Button
                          variant="danger-soft"
                          size="md"
                          iconLeft={<Trash2 className="h-4 w-4" />}
                          onClick={() => setPendingDeleteDuty(duty)}
                        >
                          {t('common.delete')}
                        </Button>
                      </div>
                    </div>

                    {duty.excludedClientIds.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 rounded-[12px] border border-[var(--sem-danger-border)]/70 bg-[var(--sem-danger-soft)]/60 px-3.5 py-2.5">
                        <span className="text-[11px] font-extrabold tracking-[0.07em] text-[var(--sem-danger-deep)] uppercase">
                          {t('duties.excludedClientsListLabel')}:
                        </span>
                        {duty.excludedClientIds.map((cid) => {
                          const client = clientsById.get(cid);
                          if (!client) return null;
                          return (
                            <span
                              key={cid}
                              className="rounded-[8px] border border-[var(--sem-danger-border)] bg-[#FFFFFF] px-2.5 py-0.5 text-[12px] font-bold text-[var(--ink-primary)]"
                            >
                              {client.name}
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {deleteErr && (
                      <NoticeBanner tone="danger" title={deleteErr.message}>
                        {deleteErr.references && deleteErr.references.length > 0 && (
                          <div className="mt-1 text-[12.5px] font-semibold">
                            {deleteErr.references.map((r) => r.label).join(', ')}
                          </div>
                        )}
                      </NoticeBanner>
                    )}

                    {isHistoryOpen && (
                      <Card variant="well" padding="sm" className="space-y-3">
                        {historyErrorByDutyId[duty.id] && (
                          <NoticeBanner tone="danger">
                            {historyErrorByDutyId[duty.id]}
                          </NoticeBanner>
                        )}
                        <DutyHistoryPanel
                          duty={duty}
                          clients={clients}
                          clientsById={clientsById}
                          history={history}
                          loading={loadingHistoryId === duty.id}
                        />
                      </Card>
                    )}
                  </Card>
                );
              })
            )}
          </section>
        </main>
      </div>

      {/* Create Duty Modal */}
      <ModalShell
        open={addModalOpen}
        onClose={() => {
          if (!creating) setAddModalOpen(false);
        }}
        size="lg"
        title={t('duties.createTitle')}
        headerIcon={<Plus className="h-5 w-5" />}
        headerIconTone="due"
        closeLabel={t('common.close')}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={creating}
              onClick={() => setAddModalOpen(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              form="create-duty-form"
              variant="primary"
              iconLeft={<Plus className="h-4 w-4" />}
              loading={creating}
              disabled={!createForm.name.trim()}
            >
              {t('duties.createButton')}
            </Button>
          </>
        }
      >
        <form
          id="create-duty-form"
          onSubmit={(e) => void handleCreate(e)}
          className="space-y-4 p-5 sm:p-6"
        >
          {createError && <NoticeBanner tone="danger">{createError}</NoticeBanner>}
          <DutyFormFields
            value={createForm}
            clients={eligibleClients}
            symbolsById={symbolsById}
            availableCategories={availablePickerCategories}
            onChange={setCreateForm}
            onOpenSymbolPicker={() => setPickerFor('create')}
          />
        </form>
      </ModalShell>

      {/* Edit Duty Modal */}
      <ModalShell
        open={editingDuty !== null && editForm !== null}
        onClose={() => {
          if (!savingEdit) {
            setEditingId(null);
            setEditForm(null);
          }
        }}
        size="lg"
        title={editingDuty?.name ?? (isEn ? 'Edit' : 'Bearbeiten')}
        subtitle={t('duties.pageTitle')}
        headerIcon={<Pencil className="h-5 w-5" />}
        headerIconTone="due"
        closeLabel={t('common.close')}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={savingEdit}
              onClick={() => {
                setEditingId(null);
                setEditForm(null);
              }}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              form="edit-duty-form"
              variant="primary"
              iconLeft={<Check className="h-4 w-4" />}
              loading={savingEdit}
              disabled={!editForm?.name.trim()}
            >
              {t('common.save')}
            </Button>
          </>
        }
      >
        {editingDuty && editForm && (
          <form
            id="edit-duty-form"
            onSubmit={(e) => void handleSaveEdit(e)}
            className="space-y-6 p-5 sm:p-6"
          >
            {editError && <NoticeBanner tone="danger">{editError}</NoticeBanner>}
            <DutyFormFields
              value={editForm}
              clients={eligibleClients}
              symbolsById={symbolsById}
              availableCategories={availablePickerCategories}
              onChange={setEditForm}
              onOpenSymbolPicker={() => setPickerFor('edit')}
            />

            {/* Calm Collapsible Assignment History Table inside Edit Modal */}
            <div className="border-t border-[var(--border-hairline)] pt-4">
              <button
                type="button"
                onClick={() => void toggleEditModalHistory(editingDuty.id)}
                className="flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-[12px] border-[1.5px] border-[var(--border-default)] bg-[var(--bg-card-sub)] px-4 py-2.5 text-left text-[14px] font-bold text-[var(--ink-primary)] transition-colors hover:border-[var(--border-strong)]"
              >
                <span className="inline-flex items-center gap-2">
                  <History className="h-4 w-4 text-[var(--role-due)]" />
                  <span>{t('duties.historyButton')}</span>
                </span>
                {editModalHistoryOpen ? (
                  <ChevronUp className="h-4 w-4 text-[var(--ink-secondary)]" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[var(--ink-secondary)]" />
                )}
              </button>

              {editModalHistoryOpen && (
                <Card variant="well" padding="sm" className="mt-3 space-y-3">
                  {historyErrorByDutyId[editingDuty.id] && (
                    <NoticeBanner tone="danger">
                      {historyErrorByDutyId[editingDuty.id]}
                    </NoticeBanner>
                  )}
                  <DutyHistoryPanel
                    duty={editingDuty}
                    clients={clients}
                    clientsById={clientsById}
                    history={historyByDutyId[editingDuty.id]}
                    loading={loadingHistoryId === editingDuty.id}
                  />
                </Card>
              )}
            </div>
          </form>
        )}
      </ModalShell>

      {/* Delete Duty Confirmation Dialog */}
      <ConfirmDialog
        open={pendingDeleteDuty !== null}
        title={t('common.delete')}
        message={
          pendingDeleteDuty
            ? `Soll der Dienst „${pendingDeleteDuty.name}“ wirklich gelöscht werden?`
            : ''
        }
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        loading={deleting}
        onCancel={() => {
          if (!deleting) setPendingDeleteDuty(null);
        }}
        onConfirm={() => {
          if (pendingDeleteDuty) {
            void handleDelete(pendingDeleteDuty.id);
          }
        }}
      />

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
            setBoot((prev) =>
              prev && !prev.symbols.some((s) => s.id === sym.id)
                ? { ...prev, symbols: [...prev.symbols, sym] }
                : prev
            );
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
