import {
  BUILT_IN_VIEW_PRESETS,
  BUNDLED_DISPLAY_LANGUAGES,
  createBlankViewPreset,
  isClientEligibleForDuties,
  isDataBearingBlockKind,
  resolveEffectiveViewComposition,
  syncLegacyConfigFromComposition,
  type DailyPlan,
  type Display,
  type DisplayViewAssignment,
  type Duty,
  type Person,
  type SavedViewPreset,
  type SymbolItem,
  type Template,
  type TemplateView,
  type TemplateViewConfig,
  type ViewType,
} from '@plan-e/shared';
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  EyeOff,
  Globe,
  Layers,
  Monitor,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  Type,
  User,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AdminHeader } from '../components/AdminHeader';
import { AppInstallGuideModal } from '../components/AppInstallGuideModal';
import { ViewCustomizerModal } from '../components/ViewCustomizerModal';
import {
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  ConfirmDialog,
  FormField,
  ModalShell,
  NoticeBanner,
  SelectField,
  TextInput,
  TimeInput,
} from '../components/ui';
import {
  createDisplay,
  deleteDisplay,
  deleteDisplayAssignment,
  deleteSavedView,
  fetchBootstrap,
  updateDisplay,
  updateDisplayAssignment,
  updateSavedView,
} from '../lib/api';

const DEV_TIME_PRESETS = ['08:00', '10:30', '12:45', '13:45', '14:30', '16:15', '17:30'];

const BUNDLED_CODES = new Set<string>(BUNDLED_DISPLAY_LANGUAGES.map((l) => l.code));

interface CreateDisplayFormState {
  name: string;
  presetId: string;
  languageChoice: string;
  customLanguage: string;
  targetClientId: string;
}

interface DeviceRenameModalState {
  displayId: string;
  name: string;
  languageChoice: string;
  customLanguage: string;
  templateOverrides: Record<string, string>;
}

export function DisplaysOverviewPage() {
  const { t } = useTranslation();
  const [displays, setDisplays] = useState<Display[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [views, setViews] = useState<TemplateView[]>([]);
  const [assignments, setAssignments] = useState<DisplayViewAssignment[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [symbols, setSymbols] = useState<SymbolItem[]>([]);
  const [duties, setDuties] = useState<Duty[]>([]);
  const [savedViews, setSavedViews] = useState<SavedViewPreset[]>([]);
  const [todayDate, setTodayDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [todayPlan, setTodayPlan] = useState<DailyPlan | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [devTime, setDevTime] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);

  // Create Display Modal State
  const [createState, setCreateState] = useState<CreateDisplayFormState | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [savingCreate, setSavingCreate] = useState(false);

  // Device Rename / Overrides Modal State
  const [deviceModal, setDeviceModal] = useState<DeviceRenameModalState | null>(null);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [savingDevice, setSavingDevice] = useState(false);

  // 2-Column Composable View Customizer Modal State
  const [customizerDisplayId, setCustomizerDisplayId] = useState<string | null>(null);

  // Saved Views Management (Rename / Delete)
  const [renamingSavedId, setRenamingSavedId] = useState<string | null>(null);
  const [renameSavedText, setRenameSavedText] = useState('');
  const [renamingSavedBusy, setRenamingSavedBusy] = useState(false);
  const [deleteSavedTarget, setDeleteSavedTarget] = useState<SavedViewPreset | null>(null);
  const [deletingSaved, setDeletingSaved] = useState(false);

  // Universal Display Delete Confirmation State
  const [deleteTarget, setDeleteTarget] = useState<Display | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [showInstallGuide, setShowInstallGuide] = useState(false);

  const load = useCallback(async () => {
    try {
      const boot = await fetchBootstrap();
      setDisplays(boot.displays);
      setTemplates(boot.templates);
      setViews(boot.views);
      setAssignments(boot.displayAssignments ?? []);
      setPeople(boot.people);
      setSymbols(boot.symbols);
      setDuties(boot.duties ?? []);
      setSavedViews(boot.savedViews ?? []);
      setTodayDate(boot.todayDate);
      setTodayPlan(boot.todayPlan);
      setLoadError(null);
      setHasLoaded(true);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 6000);
    return () => window.clearInterval(timer);
  }, [load]);

  const clients = useMemo(
    () => people.filter((p) => isClientEligibleForDuties(p)),
    [people]
  );

  const assignmentsByKey = useMemo(() => {
    const map = new Map<string, DisplayViewAssignment>();
    for (const a of assignments) {
      map.set(`${a.displayId}:${a.templateId}`, a);
    }
    return map;
  }, [assignments]);

  const viewsByTemplateId = useMemo(() => {
    const map = new Map<string, TemplateView[]>();
    for (const v of views) {
      const arr = map.get(v.templateId) ?? [];
      arr.push(v);
      map.set(v.templateId, arr);
    }
    return map;
  }, [views]);

  const clientsById = useMemo(() => {
    const map = new Map<string, Person>();
    for (const c of clients) map.set(c.id, c);
    return map;
  }, [clients]);

  const blankPreset = useMemo(() => createBlankViewPreset(), []);

  const allCreatePresets = useMemo(() => {
    const builtin = BUILT_IN_VIEW_PRESETS.map((p) => ({
      id: `builtin:${p.id}`,
      name: p.name,
      viewType: p.viewType,
      config: p.config,
    }));
    const custom = savedViews.map((sv) => ({
      id: `saved:${sv.id}`,
      name: `${sv.name}`,
      viewType: sv.viewType,
      config: sv.config,
    }));
    return [
      ...builtin,
      ...custom,
      {
        id: 'builtin:blank',
        name: t('viewCustomizer.presetsBlankTitle'),
        viewType: blankPreset.viewType,
        config: blankPreset.config,
      },
    ];
  }, [savedViews, blankPreset, t]);

  const buildDisplayHref = (displayId: string) => {
    const base = `/display/${displayId}`;
    if (import.meta.env.DEV && devTime) {
      return `${base}?time=${encodeURIComponent(devTime)}`;
    }
    return base;
  };

  const copyDisplayUrl = async (displayId: string) => {
    const fullUrl = `${window.location.origin}${buildDisplayHref(displayId)}`;
    let copied = false;

    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(fullUrl);
        copied = true;
      } catch {
        // Fallback below for insecure HTTP LAN contexts
      }
    }

    if (!copied) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = fullUrl;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        textarea.style.pointerEvents = 'none';
        document.body.appendChild(textarea);
        textarea.select();
        copied = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setErrorMsg(null);
      setCopiedId(displayId);
      window.setTimeout(() => setCopiedId(null), 2000);
    } else {
      setErrorMsg(`Link konnte nicht kopiert werden: ${fullUrl}`);
    }
  };

  const openCreateModal = () => {
    setErrorMsg(null);
    setCreateError(null);
    setCreateState({
      name: '',
      presetId: 'builtin:group_overview',
      languageChoice: 'de',
      customLanguage: '',
      targetClientId: '',
    });
  };

  const handleCreateSubmit = async (openCustomizerAfter: boolean) => {
    if (!createState || !createState.name.trim()) return;
    const chosenPreset =
      allCreatePresets.find((p) => p.id === createState.presetId) ?? allCreatePresets[0];
    const comp = resolveEffectiveViewComposition(
      chosenPreset.viewType,
      chosenPreset.config
    );
    const syncedCfg = syncLegacyConfigFromComposition(chosenPreset.viewType, comp);
    const resolvedLang =
      createState.languageChoice === '__custom__'
        ? createState.customLanguage.trim().toLowerCase() || 'de'
        : createState.languageChoice;
    const usesTargetClient =
      chosenPreset.viewType === 'single_client' ||
      comp.blocks.some((b) => b.filter.clientScope === 'display_target');

    setSavingCreate(true);
    setCreateError(null);
    try {
      const created = await createDisplay({
        name: createState.name.trim(),
        viewType: chosenPreset.viewType,
        language: resolvedLang,
        viewConfig: syncedCfg,
        targetClientId: usesTargetClient ? createState.targetClientId || null : null,
      });
      setDisplays((prev) => [...prev, created]);
      setCreateState(null);
      if (openCustomizerAfter) {
        setCustomizerDisplayId(created.id);
      }
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingCreate(false);
    }
  };

  const openDeviceModal = (disp: Display) => {
    const isBundled = BUNDLED_CODES.has(disp.language);
    const overrides: Record<string, string> = {};
    for (const tpl of templates) {
      const existing = assignmentsByKey.get(`${disp.id}:${tpl.id}`);
      if (existing) {
        overrides[tpl.id] = existing.viewId;
      }
    }
    setDeviceError(null);
    setDeviceModal({
      displayId: disp.id,
      name: disp.name,
      languageChoice: isBundled ? disp.language : '__custom__',
      customLanguage: isBundled ? '' : disp.language,
      templateOverrides: overrides,
    });
  };

  const handleDeviceModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deviceModal || !deviceModal.name.trim()) return;
    const disp = displays.find((d) => d.id === deviceModal.displayId);
    if (!disp) return;

    const resolvedLang =
      deviceModal.languageChoice === '__custom__'
        ? deviceModal.customLanguage.trim().toLowerCase() || 'de'
        : deviceModal.languageChoice;

    setSavingDevice(true);
    setDeviceError(null);
    let partialMutationStarted = false;
    try {
      const updated = await updateDisplay(disp.id, {
        name: deviceModal.name.trim(),
        language: resolvedLang,
      });
      partialMutationStarted = true;

      const nextAssignmentUpdates: Array<{
        templateId: string;
        saved: DisplayViewAssignment | null;
      }> = [];

      for (const tpl of templates) {
        const tplViews = viewsByTemplateId.get(tpl.id) ?? [];
        if (tplViews.length === 0) continue;
        const prevViewId = assignmentsByKey.get(`${disp.id}:${tpl.id}`)?.viewId ?? '';
        const nextViewId = deviceModal.templateOverrides[tpl.id] ?? '';
        if (prevViewId === nextViewId) continue;

        if (!nextViewId) {
          if (prevViewId) {
            await deleteDisplayAssignment(disp.id, tpl.id);
            nextAssignmentUpdates.push({ templateId: tpl.id, saved: null });
          }
        } else {
          const savedAssign = await updateDisplayAssignment(disp.id, {
            templateId: tpl.id,
            viewId: nextViewId,
            targetClientId: disp.targetClientId ?? null,
          });
          nextAssignmentUpdates.push({ templateId: tpl.id, saved: savedAssign });
        }
      }

      setDisplays((prev) => prev.map((d) => (d.id === disp.id ? updated : d)));
      setAssignments((prev) => {
        let next = prev;
        for (const upd of nextAssignmentUpdates) {
          if (!upd.saved) {
            next = next.filter(
              (a) => !(a.displayId === disp.id && a.templateId === upd.templateId)
            );
          } else {
            const saved = upd.saved;
            const exists = next.some(
              (a) => a.displayId === disp.id && a.templateId === upd.templateId
            );
            next = exists
              ? next.map((a) =>
                  a.displayId === disp.id && a.templateId === upd.templateId ? saved : a
                )
              : [...next, saved];
          }
        }
        return next;
      });
      setDeviceModal(null);
    } catch (err) {
      setDeviceError(err instanceof Error ? err.message : String(err));
      if (partialMutationStarted) {
        await load();
      }
    } finally {
      setSavingDevice(false);
    }
  };

  const handleSaveFromCustomizer = async (
    displayId: string,
    data: {
      name: string;
      language: string;
      targetClientId: string | null;
      viewType: ViewType;
      viewConfig: TemplateViewConfig;
    }
  ) => {
    const updated = await updateDisplay(displayId, {
      name: data.name,
      language: data.language,
      targetClientId: data.targetClientId,
      viewType: data.viewType,
      viewConfig: data.viewConfig,
    });
    setDisplays((prev) => prev.map((d) => (d.id === displayId ? updated : d)));
    // Server clears display_view_assignments when viewType or viewConfig changes
    setAssignments((prev) => prev.filter((a) => a.displayId !== displayId));
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setErrorMsg(null);
    try {
      await deleteDisplay(deleteTarget.id);
      setDisplays((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      setAssignments((prev) => prev.filter((a) => a.displayId !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveRenameSavedView = async (preset: SavedViewPreset) => {
    const trimmed = renameSavedText.trim();
    if (!trimmed) return;
    setRenamingSavedBusy(true);
    setErrorMsg(null);
    try {
      const updated = await updateSavedView(preset.id, { name: trimmed });
      setSavedViews((prev) => prev.map((sv) => (sv.id === preset.id ? updated : sv)));
      setRenamingSavedId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setRenamingSavedBusy(false);
    }
  };

  const handleConfirmDeleteSavedView = async () => {
    if (!deleteSavedTarget) return;
    setDeletingSaved(true);
    setErrorMsg(null);
    try {
      await deleteSavedView(deleteSavedTarget.id);
      setSavedViews((prev) => prev.filter((sv) => sv.id !== deleteSavedTarget.id));
      setDeleteSavedTarget(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setDeletingSaved(false);
    }
  };

  const formatLanguageName = (code: string) => {
    const found = BUNDLED_DISPLAY_LANGUAGES.find((l) => l.code === code);
    return found ? `${found.nativeName} (${found.code.toUpperCase()})` : code.toUpperCase();
  };

  const customizerDisplay = useMemo(
    () => displays.find((d) => d.id === customizerDisplayId) ?? null,
    [displays, customizerDisplayId]
  );

  const selectedCreatePreset = useMemo(
    () =>
      createState
        ? allCreatePresets.find((p) => p.id === createState.presetId) ?? allCreatePresets[0]
        : null,
    [createState, allCreatePresets]
  );

  const createUsesTargetClient = useMemo(() => {
    if (!selectedCreatePreset) return false;
    const comp = resolveEffectiveViewComposition(
      selectedCreatePreset.viewType,
      selectedCreatePreset.config
    );
    return (
      selectedCreatePreset.viewType === 'single_client' ||
      comp.blocks.some((b) => b.filter.clientScope === 'display_target')
    );
  }, [selectedCreatePreset]);

  return (
    <div className="bg-magnet-dots flex h-dvh flex-col overflow-hidden text-[var(--ink-primary)]">
      <AdminHeader
        backTo="/admin/system"
        backLabel={t('dashboard.backToAdminArea')}
        title={t('displaysPage.title')}
        subtitle={t('displaysPage.subtitle')}
      />

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        <main className="mx-auto max-w-6xl space-y-5 px-5 py-7 sm:px-6">
          {/* Calm Non-Technical Mental Model Clarification & Top Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <NoticeBanner tone="info" className="min-w-[260px] flex-1">
              {t('displaysPage.everydayOverviewHint')}
            </NoticeBanner>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="secondary"
                iconLeft={<Smartphone className="h-4 w-4 text-[var(--brand-petrol)]" />}
                onClick={() => setShowInstallGuide(true)}
              >
                {t('pwa.openGuideBtn')}
              </Button>
              <Button
                variant="primary"
                iconLeft={<Plus className="h-4 w-4" />}
                onClick={openCreateModal}
              >
                {t('displaysPage.createDisplayBtn')}
              </Button>
            </div>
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

          {errorMsg && <NoticeBanner tone="danger">{errorMsg}</NoticeBanner>}

          {!hasLoaded && !loadError && (
            <div className="py-12 text-center text-[15px] font-semibold text-[var(--ink-secondary)]">
              {t('common.loading')}
            </div>
          )}

          {/* Dev Time Simulator (DEV only) */}
          {import.meta.env.DEV && (
            <Card variant="well" padding="sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-[0.09em] text-[var(--accent-honey-deep)] uppercase">
                    <Clock className="h-4 w-4 text-[var(--accent-honey)]" />
                    <span>{t('displaysPage.devClockTitle')}</span>
                  </span>
                  <div className="w-[136px]">
                    <TimeInput
                      value={devTime}
                      onChange={(e) => setDevTime(e.target.value)}
                      aria-label={t('displaysPage.devClockTitle')}
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {DEV_TIME_PRESETS.map((preset) => (
                      <Button
                        key={preset}
                        size="sm"
                        variant={devTime === preset ? 'warm' : 'secondary'}
                        onClick={() => setDevTime(preset)}
                        className="font-mono tabular-nums min-h-[44px] px-2.5"
                      >
                        {preset}
                      </Button>
                    ))}
                  </div>
                </div>

                {devTime && (
                  <Button
                    size="sm"
                    variant="secondary"
                    iconLeft={<RotateCcw className="h-3.5 w-3.5" />}
                    onClick={() => setDevTime('')}
                  >
                    {t('displaysPage.devClockRealtime')}
                  </Button>
                )}
              </div>
            </Card>
          )}

          {/* Registered Displays Grid */}
          <div className="grid gap-5 lg:grid-cols-2">
            {displays.map((disp) => {
              const isOnline = (disp.onlineCount ?? 0) > 0;
              const displayHref = buildDisplayHref(disp.id);
              const comp = resolveEffectiveViewComposition(disp.viewType, disp.viewConfig);
              const dataBlocks = comp.blocks.filter((b) => isDataBearingBlockKind(b.kind));
              const usesTargetClient =
                disp.viewType === 'single_client' ||
                dataBlocks.some(
                  (b) =>
                    b.filter.clientScope === 'display_target' ||
                    b.kind === 'client_focus_card'
                );
              const isFullyAnonymous =
                dataBlocks.length > 0 &&
                dataBlocks.every((b) => b.filter.clientScope === 'hide_clients');
              const primaryTimeWindow =
                dataBlocks.find((b) => b.zone === 'main')?.filter.timeWindow ??
                dataBlocks[0]?.filter.timeWindow ??
                null;

              const targetClient = disp.targetClientId
                ? clientsById.get(disp.targetClientId)
                : null;
              const activeOverrideCount = templates.filter((tpl) =>
                assignmentsByKey.has(`${disp.id}:${tpl.id}`)
              ).length;

              return (
                <Card
                  key={disp.id}
                  variant="paper"
                  className="flex flex-col justify-between"
                >
                  <div>
                    <CardHeader
                      icon={<Monitor className="h-5 w-5" />}
                      iconTone="petrol"
                      title={disp.name}
                      kicker={
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-[7px] border px-2 py-0.5 text-[11px] font-bold tracking-[0.04em] normal-case ${
                            isOnline
                              ? 'border-[var(--sem-success-border)] bg-[var(--sem-success-soft)] text-[var(--sem-success-deep)]'
                              : 'border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] text-[var(--sem-danger-deep)]'
                          }`}
                        >
                          {isOnline ? (
                            <Wifi className="h-3 w-3 shrink-0 text-[var(--sem-success)]" />
                          ) : (
                            <WifiOff className="h-3 w-3 shrink-0 text-[var(--sem-danger)]" />
                          )}
                          <span>
                            {isOnline
                              ? `${t('common.online')} (${disp.onlineCount})`
                              : t('common.offline')}
                          </span>
                        </span>
                      }
                      action={
                        <Button
                          variant="danger-soft"
                          size="sm"
                          iconLeft={<Trash2 className="h-4 w-4" />}
                          aria-label={`${t('displaysPage.deleteBtn')}: ${disp.name}`}
                          onClick={() => setDeleteTarget(disp)}
                          className="min-h-[44px]"
                        >
                          {t('common.delete')}
                        </Button>
                      }
                    />

                    <CardContent padding="md" className="space-y-3 pt-1">
                      {/* Plain-German Composition Summary Chips */}
                      <div className="flex flex-wrap gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)] px-2.5 py-1 text-xs font-bold text-[var(--brand-petrol-deep)]">
                          <Layers className="h-3.5 w-3.5" />
                          <span>
                            {t(`viewCustomizer.archetypes.${comp.canvasLayout}.label`)}
                          </span>
                        </span>

                        <span className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-card-sub)] px-2.5 py-1 text-xs font-bold text-[var(--ink-secondary)]">
                          {comp.blocks.length === 1
                            ? t('displaysPage.summaryBlocksCount', { count: 1 })
                            : t('displaysPage.summaryBlocksCountPlural', {
                                count: comp.blocks.length,
                              })}
                        </span>

                        {primaryTimeWindow && (
                          <span className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-card-sub)] px-2.5 py-1 text-xs font-semibold text-[var(--ink-secondary)]">
                            {t(`viewCustomizer.timeWindows.${primaryTimeWindow}`)}
                          </span>
                        )}

                        {comp.presentation.orientationHint !== 'auto' && (
                          <span className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-card-sub)] px-2.5 py-1 text-xs font-semibold text-[var(--ink-secondary)]">
                            {t(
                              `viewCustomizer.orientations.${comp.presentation.orientationHint}`
                            )}
                          </span>
                        )}

                        <span className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-card-sub)] px-2.5 py-1 text-xs font-semibold text-[var(--ink-secondary)]">
                          <Globe className="h-3 w-3 text-[var(--ink-muted)]" />
                          <span>{formatLanguageName(disp.language)}</span>
                        </span>

                        {isFullyAnonymous && (
                          <span className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--sem-success-border)] bg-[var(--sem-success-soft)] px-2.5 py-1 text-xs font-bold text-[var(--sem-success-deep)]">
                            <EyeOff className="h-3 w-3" />
                            <span>{t('displaysPage.summaryAnonymousBadge')}</span>
                          </span>
                        )}

                        {!comp.presentation.showCardLabels && (
                          <span className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-well)] px-2.5 py-1 text-xs font-semibold text-[var(--ink-secondary)]">
                            <Type className="h-3 w-3" />
                            <span>{t('displaysPage.cardLabelsHiddenBadge')}</span>
                          </span>
                        )}

                        {activeOverrideCount > 0 && (
                          <span className="rounded-[8px] border border-[var(--accent-honey-border)] bg-[var(--accent-honey-soft)] px-2.5 py-1 text-xs font-bold text-[var(--accent-honey-deep)]">
                            {t('displaysPage.templateOverrideToggle')} ({activeOverrideCount})
                          </span>
                        )}
                      </div>

                      {/* Target Resident row (shown when display targets a resident) */}
                      {(usesTargetClient || disp.targetClientId) && (
                        <div className="flex items-center justify-between gap-2 rounded-[12px] border border-[var(--role-client-border)] bg-[var(--role-client-soft)] px-3.5 py-2.5">
                          <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[var(--role-client-deep)]">
                            <User className="h-3.5 w-3.5 text-[var(--role-client)]" />
                            <span>
                              {usesTargetClient
                                ? t('displaysPage.targetClientLabel')
                                : t('displaysPage.targetClientOptionalLabel')}
                            </span>
                          </span>
                          <span className="text-[13.5px] font-extrabold text-[var(--ink-primary)]">
                            {targetClient
                              ? targetClient.name
                              : usesTargetClient
                                ? t('displaysPage.noClientSelected')
                                : t('displaysPage.allClientsGroupOption')}
                          </span>
                        </div>
                      )}

                      {/* Copyable Kiosk URL bar */}
                      <div className="flex items-center justify-between gap-2 rounded-[11px] border border-[var(--border-hairline)] bg-[var(--bg-quiet)] px-3 py-1.5">
                        <code className="min-w-0 flex-1 truncate font-mono text-xs font-semibold text-[var(--ink-secondary)]">
                          {displayHref}
                        </code>
                        <Button
                          variant="ghost"
                          size="sm"
                          iconLeft={
                            copiedId === disp.id ? (
                              <Check className="h-3.5 w-3.5 text-[var(--sem-success)]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )
                          }
                          aria-label={`${
                            copiedId === disp.id
                              ? t('dashboard.copied')
                              : t('dashboard.copyUrl')
                          }: ${disp.name}`}
                          onClick={() => void copyDisplayUrl(disp.id)}
                          className="min-h-[44px] px-3 text-xs"
                        >
                          {copiedId === disp.id
                            ? t('dashboard.copied')
                            : t('dashboard.copyUrl')}
                        </Button>
                      </div>
                    </CardContent>
                  </div>

                  <CardFooter align="between">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="warm"
                        size="sm"
                        iconLeft={<SlidersHorizontal className="h-4 w-4" />}
                        aria-label={`${t('displaysPage.customizeViewBtn')}: ${disp.name}`}
                        onClick={() => setCustomizerDisplayId(disp.id)}
                        className="min-h-[44px]"
                      >
                        {t('displaysPage.customizeViewBtn')}
                      </Button>

                      <Button
                        variant="secondary"
                        size="sm"
                        iconLeft={<Pencil className="h-4 w-4" />}
                        aria-label={`${t('displaysPage.deviceAndOverridesBtn')}: ${disp.name}`}
                        onClick={() => openDeviceModal(disp)}
                        className="min-h-[44px]"
                      >
                        {t('displaysPage.deviceAndOverridesBtn')}
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        iconLeft={<Smartphone className="h-4 w-4" />}
                        aria-label={`${t('pwa.installApp')}: ${disp.name}`}
                        onClick={() => setShowInstallGuide(true)}
                        className="min-h-[44px]"
                      >
                        {t('pwa.installApp')}
                      </Button>
                    </div>

                    <a
                      href={displayHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${t('dashboard.openDisplay')}: ${disp.name}`}
                      className="inline-flex min-h-[44px] shrink-0 select-none items-center justify-center gap-1.5 rounded-[10px] border-[1.5px] border-[var(--brand-petrol-deep)] bg-[var(--brand-petrol)] px-3.5 text-sm font-bold leading-none text-[#FFFDF8] shadow-[var(--shadow-btn-primary)] transition-[transform,background-color,box-shadow] duration-100 ease-out hover:bg-[#1C5766] active:translate-y-[1.5px] active:shadow-[0_1px_0_#174B58] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-card)]"
                    >
                      <span>{t('dashboard.openDisplay')}</span>
                      <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </a>
                  </CardFooter>
                </Card>
              );
            })}
          </div>

          {/* Saved Reusable View Presets Management Section */}
          {savedViews.length > 0 && (
            <Card variant="paper" padding="md" className="space-y-3 sm:p-6">
              <div>
                <h2 className="font-display text-[19px] font-semibold text-[var(--ink-primary)]">
                  {t('displaysPage.summarySavedViewsTitle', {
                    count: savedViews.length,
                  })}
                </h2>
                <p className="mt-0.5 text-[13.5px] font-medium text-[var(--ink-secondary)]">
                  {t('displaysPage.summarySavedViewsHint')}
                </p>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                {savedViews.map((sv) => {
                  const isRenaming = renamingSavedId === sv.id;
                  const svComp = resolveEffectiveViewComposition(sv.viewType, sv.config);
                  return (
                    <div
                      key={sv.id}
                      className="flex flex-wrap items-center justify-between gap-2.5 rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-card-sub)] p-3.5"
                    >
                      {isRenaming ? (
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                          <TextInput
                            value={renameSavedText}
                            onChange={(e) => setRenameSavedText(e.target.value)}
                            className="!min-h-[40px] min-w-[160px] flex-1"
                          />
                          <Button
                            size="sm"
                            variant="primary"
                            loading={renamingSavedBusy}
                            disabled={!renameSavedText.trim()}
                            onClick={() => void handleSaveRenameSavedView(sv)}
                          >
                            {t('viewCustomizer.presetSaveRenameBtn')}
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={renamingSavedBusy}
                            onClick={() => setRenamingSavedId(null)}
                          >
                            {t('common.cancel')}
                          </Button>
                        </div>
                      ) : (
                        <>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <Sparkles className="h-4 w-4 shrink-0 text-[var(--accent-honey)]" />
                              <span className="truncate text-[14.5px] font-bold text-[var(--ink-primary)]">
                                {sv.name}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)]">
                              <span>
                                {t(`viewCustomizer.archetypes.${svComp.canvasLayout}.label`)}
                              </span>
                              <span>·</span>
                              <span>
                                {svComp.blocks.length === 1
                                  ? t('displaysPage.summaryBlocksCount', { count: 1 })
                                  : t('displaysPage.summaryBlocksCountPlural', {
                                      count: svComp.blocks.length,
                                    })}
                              </span>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="secondary"
                              iconLeft={<Pencil className="h-3.5 w-3.5" />}
                              aria-label={`${t('viewCustomizer.presetRenameBtn')}: ${sv.name}`}
                              onClick={() => {
                                setRenamingSavedId(sv.id);
                                setRenameSavedText(sv.name);
                              }}
                            >
                              {t('viewCustomizer.presetRenameBtn')}
                            </Button>
                            <Button
                              size="sm"
                              variant="danger-soft"
                              iconLeft={<Trash2 className="h-3.5 w-3.5" />}
                              aria-label={`${t('common.delete')}: ${sv.name}`}
                              onClick={() => setDeleteSavedTarget(sv)}
                            />
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </main>
      </div>

      {/* Create Display Modal */}
      <ModalShell
        open={createState !== null}
        onClose={() => {
          if (!savingCreate) setCreateState(null);
        }}
        size="md"
        title={t('displaysPage.createTitle')}
        subtitle={t('displaysPage.subtitle')}
        headerIcon={<Monitor className="h-5 w-5" />}
        headerIconTone="petrol"
        closeLabel={t('common.close')}
        bodyClassName="p-5 sm:p-6"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={savingCreate}
              onClick={() => setCreateState(null)}
            >
              {t('common.cancel')}
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                loading={savingCreate}
                disabled={!createState?.name.trim()}
                onClick={() => void handleCreateSubmit(false)}
              >
                {t('displaysPage.createSubmit')}
              </Button>
              <Button
                variant="primary"
                loading={savingCreate}
                disabled={!createState?.name.trim()}
                iconLeft={<SlidersHorizontal className="h-4 w-4" />}
                onClick={() => void handleCreateSubmit(true)}
              >
                {t('displaysPage.createAndCustomizeSubmit')}
              </Button>
            </div>
          </>
        }
      >
        {createState && (
          <div className="space-y-4">
            {createError && <NoticeBanner tone="danger">{createError}</NoticeBanner>}

            <FormField
              label={t('displaysPage.nameLabel')}
              htmlFor="create-display-name"
              required
            >
              <TextInput
                id="create-display-name"
                required
                value={createState.name}
                onChange={(e) =>
                  setCreateState((prev) =>
                    prev ? { ...prev, name: e.target.value } : prev
                  )
                }
                placeholder={t('displaysPage.namePlaceholder')}
              />
            </FormField>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label={t('displaysPage.startingPresetLabel')}
                htmlFor="create-display-preset"
              >
                <SelectField
                  id="create-display-preset"
                  value={createState.presetId}
                  onChange={(e) =>
                    setCreateState((prev) =>
                      prev ? { ...prev, presetId: e.target.value } : prev
                    )
                  }
                >
                  {allCreatePresets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </SelectField>
              </FormField>

              <FormField
                label={t('displaysPage.languageLabel')}
                htmlFor="create-display-lang"
              >
                <SelectField
                  id="create-display-lang"
                  value={createState.languageChoice}
                  onChange={(e) =>
                    setCreateState((prev) =>
                      prev ? { ...prev, languageChoice: e.target.value } : prev
                    )
                  }
                >
                  {BUNDLED_DISPLAY_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.nativeName} ({lang.code.toUpperCase()})
                    </option>
                  ))}
                  <option value="__custom__">
                    {t('displaysPage.customLanguageOption')}
                  </option>
                </SelectField>
              </FormField>
            </div>

            {createState.languageChoice === '__custom__' && (
              <FormField
                label={t('displaysPage.customLanguageOption')}
                htmlFor="create-display-custom-lang"
              >
                <TextInput
                  id="create-display-custom-lang"
                  value={createState.customLanguage}
                  onChange={(e) =>
                    setCreateState((prev) =>
                      prev ? { ...prev, customLanguage: e.target.value } : prev
                    )
                  }
                  placeholder={t('displaysPage.customLanguagePlaceholder')}
                />
              </FormField>
            )}

            {createUsesTargetClient && (
              <div className="rounded-[14px] border border-[var(--role-client-border)] bg-[var(--role-client-soft)] p-4">
                <FormField
                  label={t('displaysPage.targetClientLabel')}
                  htmlFor="create-display-client"
                >
                  <SelectField
                    id="create-display-client"
                    value={createState.targetClientId}
                    onChange={(e) =>
                      setCreateState((prev) =>
                        prev ? { ...prev, targetClientId: e.target.value } : prev
                      )
                    }
                  >
                    <option value="">{t('displaysPage.noClientSelected')}</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </SelectField>
                </FormField>
              </div>
            )}
          </div>
        )}
      </ModalShell>

      {/* Device Rename, Language & Optional Per-Template Overrides Modal */}
      <ModalShell
        open={deviceModal !== null}
        onClose={() => {
          if (!savingDevice) setDeviceModal(null);
        }}
        size="md"
        title={t('displaysPage.deviceAndOverridesTitle')}
        subtitle={t('displaysPage.deviceAndOverridesSubtitle')}
        headerIcon={<Pencil className="h-5 w-5" />}
        headerIconTone="petrol"
        closeLabel={t('common.close')}
        bodyClassName="p-5 sm:p-6"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={savingDevice}
              onClick={() => setDeviceModal(null)}
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              type="submit"
              form="device-overrides-form"
              loading={savingDevice}
              disabled={!deviceModal?.name.trim()}
            >
              {t('common.save')}
            </Button>
          </>
        }
      >
        {deviceModal && (
          <form
            id="device-overrides-form"
            onSubmit={(e) => void handleDeviceModalSubmit(e)}
            className="space-y-4"
          >
            {deviceError && <NoticeBanner tone="danger">{deviceError}</NoticeBanner>}

            <FormField
              label={t('displaysPage.nameLabel')}
              htmlFor="device-form-name"
              required
            >
              <TextInput
                id="device-form-name"
                required
                value={deviceModal.name}
                onChange={(e) =>
                  setDeviceModal((prev) =>
                    prev ? { ...prev, name: e.target.value } : prev
                  )
                }
              />
            </FormField>

            <FormField
              label={t('displaysPage.languageLabel')}
              htmlFor="device-form-lang"
            >
              <SelectField
                id="device-form-lang"
                value={deviceModal.languageChoice}
                onChange={(e) =>
                  setDeviceModal((prev) =>
                    prev ? { ...prev, languageChoice: e.target.value } : prev
                  )
                }
              >
                {BUNDLED_DISPLAY_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.nativeName} ({lang.code.toUpperCase()})
                  </option>
                ))}
                <option value="__custom__">
                  {t('displaysPage.customLanguageOption')}
                </option>
              </SelectField>
            </FormField>

            {deviceModal.languageChoice === '__custom__' && (
              <FormField
                label={t('displaysPage.customLanguageOption')}
                htmlFor="device-form-custom-lang"
              >
                <TextInput
                  id="device-form-custom-lang"
                  value={deviceModal.customLanguage}
                  onChange={(e) =>
                    setDeviceModal((prev) =>
                      prev ? { ...prev, customLanguage: e.target.value } : prev
                    )
                  }
                  placeholder={t('displaysPage.customLanguagePlaceholder')}
                />
              </FormField>
            )}

            {views.length > 0 && (
              <Card variant="well" padding="sm" className="space-y-3">
                <div className="text-[12px] font-extrabold tracking-[0.06em] text-[var(--ink-secondary)] uppercase">
                  {t('displaysPage.templateOverrideToggle')}
                </div>
                <div className="space-y-2.5">
                  {templates.map((tpl) => {
                    const tplViews = viewsByTemplateId.get(tpl.id) ?? [];
                    if (tplViews.length === 0) return null;
                    return (
                      <FormField
                        key={tpl.id}
                        label={tpl.name}
                        htmlFor={`device-override-${tpl.id}`}
                      >
                        <SelectField
                          id={`device-override-${tpl.id}`}
                          value={deviceModal.templateOverrides[tpl.id] ?? ''}
                          onChange={(e) =>
                            setDeviceModal((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    templateOverrides: {
                                      ...prev.templateOverrides,
                                      [tpl.id]: e.target.value,
                                    },
                                  }
                                : prev
                            )
                          }
                        >
                          <option value="">
                            {t('displaysPage.templateOverrideDefault')}
                          </option>
                          {tplViews.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                            </option>
                          ))}
                        </SelectField>
                      </FormField>
                    );
                  })}
                </div>
              </Card>
            )}
          </form>
        )}
      </ModalShell>

      {/* 2-Column Composable View Studio */}
      {customizerDisplay && (
        <ViewCustomizerModal
          open={true}
          onClose={() => setCustomizerDisplayId(null)}
          clientAgnostic={false}
          displayId={customizerDisplay.id}
          initialName={customizerDisplay.name}
          initialLanguage={customizerDisplay.language}
          initialTargetClientId={customizerDisplay.targetClientId}
          initialViewType={customizerDisplay.viewType}
          initialConfig={customizerDisplay.viewConfig}
          templates={templates}
          symbols={symbols}
          people={people}
          duties={duties}
          todayDate={todayDate}
          todayPlan={todayPlan}
          savedViews={savedViews}
          onSavedViewsChange={setSavedViews}
          onSaveDisplay={(data) => handleSaveFromCustomizer(customizerDisplay.id, data)}
        />
      )}

      {/* Universal Display Delete Confirmation Dialog */}
      <ConfirmDialog
        open={deleteTarget !== null}
        destructive={true}
        loading={deleting}
        title={t('displaysPage.deleteBtn')}
        message={
          deleteTarget ? (
            <>
              Möchtest du das Display <strong>„{deleteTarget.name}“</strong> (
              <code className="font-mono text-xs">/display/{deleteTarget.id}</code>)
              wirklich dauerhaft löschen?
            </>
          ) : null
        }
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />

      {/* Saved View Preset Delete Confirmation Dialog */}
      <ConfirmDialog
        open={deleteSavedTarget !== null}
        destructive={true}
        loading={deletingSaved}
        title={t('viewCustomizer.presetDeleteTitle')}
        message={
          deleteSavedTarget
            ? t('viewCustomizer.presetDeleteDesc', {
                name: deleteSavedTarget.name,
              })
            : null
        }
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void handleConfirmDeleteSavedView()}
        onCancel={() => {
          if (!deletingSaved) setDeleteSavedTarget(null);
        }}
      />

      <AppInstallGuideModal
        open={showInstallGuide}
        onClose={() => setShowInstallGuide(false)}
      />
    </div>
  );
}
