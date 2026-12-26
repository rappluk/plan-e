import {
  BUNDLED_DISPLAY_LANGUAGES,
  getDefaultViewConfig,
  isClientEligibleForDuties,
  type Display,
  type DisplayViewAssignment,
  type Person,
  type SlotSection,
  type Template,
  type TemplateView,
  type ViewLayoutMode,
  type ViewType,
} from '@plan-e/shared';
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  Layers,
  Monitor,
  Pencil,
  Plus,
  RotateCcw,
  Smartphone,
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
  fetchBootstrap,
  updateDisplay,
  updateDisplayAssignment,
} from '../lib/api';

const DEV_TIME_PRESETS = ['08:00', '10:30', '12:45', '13:45', '14:30', '16:15', '17:30'];

const BUNDLED_CODES = new Set<string>(BUNDLED_DISPLAY_LANGUAGES.map((l) => l.code));

interface DisplayFormState {
  mode: 'create' | 'edit';
  displayId?: string;
  name: string;
  viewType: ViewType;
  languageChoice: string;
  customLanguage: string;
  targetClientId: string;
  showCardLabels: boolean;
  layoutMode: ViewLayoutMode;
  chronologyWindowMode: 'full' | 'current_and_next';
  includedSections: SlotSection[];
  templateOverrides: Record<string, string>;
}

export function DisplaysOverviewPage() {
  const { t } = useTranslation();
  const [displays, setDisplays] = useState<Display[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [views, setViews] = useState<TemplateView[]>([]);
  const [assignments, setAssignments] = useState<DisplayViewAssignment[]>([]);
  const [clients, setClients] = useState<Person[]>([]);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [devTime, setDevTime] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);

  // Create / Edit Modal State
  const [formState, setFormState] = useState<DisplayFormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);

  // Universal Delete Confirmation State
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
      setClients(boot.people.filter((p) => isClientEligibleForDuties(p)));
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
    const defaults = getDefaultViewConfig('group_overview');
    setErrorMsg(null);
    setFormError(null);
    setFormState({
      mode: 'create',
      name: '',
      viewType: 'group_overview',
      languageChoice: 'de',
      customLanguage: '',
      targetClientId: '',
      showCardLabels: true,
      layoutMode: defaults.layoutMode,
      chronologyWindowMode: defaults.chronologyWindowMode,
      includedSections: defaults.includedSections,
      templateOverrides: {},
    });
  };

  const openEditModal = (disp: Display) => {
    const isBundled = BUNDLED_CODES.has(disp.language);
    const overrides: Record<string, string> = {};
    for (const tpl of templates) {
      const existing = assignmentsByKey.get(`${disp.id}:${tpl.id}`);
      if (existing) {
        overrides[tpl.id] = existing.viewId;
      }
    }
    setErrorMsg(null);
    setFormError(null);
    setFormState({
      mode: 'edit',
      displayId: disp.id,
      name: disp.name,
      viewType: disp.viewType,
      languageChoice: isBundled ? disp.language : '__custom__',
      customLanguage: isBundled ? '' : disp.language,
      targetClientId: disp.targetClientId ?? '',
      showCardLabels: disp.viewConfig.showCardLabels,
      layoutMode: disp.viewConfig.layoutMode,
      chronologyWindowMode: disp.viewConfig.chronologyWindowMode,
      includedSections: disp.viewConfig.includedSections,
      templateOverrides: overrides,
    });
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState || !formState.name.trim()) return;

    const resolvedLang =
      formState.languageChoice === '__custom__'
        ? formState.customLanguage.trim().toLowerCase() || 'de'
        : formState.languageChoice;

    const resolvedTargetClientId =
      formState.viewType === 'single_client' || formState.viewType === 'current_item_focus'
        ? formState.targetClientId || null
        : null;

    setSavingForm(true);
    setErrorMsg(null);
    setFormError(null);
    let partialMutationStarted = false;
    try {
      if (formState.mode === 'create') {
        const created = await createDisplay({
          name: formState.name.trim(),
          viewType: formState.viewType,
          language: resolvedLang,
          viewConfig: {
            layoutMode: formState.layoutMode,
            chronologyWindowMode: formState.chronologyWindowMode,
            includedSections: formState.includedSections,
            showCardLabels: formState.showCardLabels,
          },
          targetClientId: resolvedTargetClientId,
        });
        setDisplays((prev) => [...prev, created]);
        setFormState(null);
      } else if (formState.displayId) {
        const displayId = formState.displayId;
        const original = displays.find((d) => d.id === displayId);
        const updated = await updateDisplay(displayId, {
          name: formState.name.trim(),
          viewType: formState.viewType,
          language: resolvedLang,
          targetClientId: resolvedTargetClientId,
          viewConfig: {
            layoutMode: formState.layoutMode,
            chronologyWindowMode: formState.chronologyWindowMode,
            includedSections: formState.includedSections,
            showCardLabels: formState.showCardLabels,
          },
        });
        partialMutationStarted = true;

        const viewTypeChanged = original && original.viewType !== formState.viewType;
        const nextAssignmentUpdates: Array<{
          templateId: string;
          saved: DisplayViewAssignment | null;
        }> = [];

        // Sync any template-specific view overrides
        for (const tpl of templates) {
          const tplViews = viewsByTemplateId.get(tpl.id) ?? [];
          if (tplViews.length === 0) continue;
          const prevViewId = assignmentsByKey.get(`${displayId}:${tpl.id}`)?.viewId ?? '';
          const nextViewId = formState.templateOverrides[tpl.id] ?? '';
          if (prevViewId === nextViewId && !viewTypeChanged) continue;

          if (!nextViewId) {
            if (prevViewId) {
              await deleteDisplayAssignment(displayId, tpl.id);
              nextAssignmentUpdates.push({ templateId: tpl.id, saved: null });
            }
          } else {
            const savedAssign = await updateDisplayAssignment(displayId, {
              templateId: tpl.id,
              viewId: nextViewId,
              targetClientId: resolvedTargetClientId,
            });
            nextAssignmentUpdates.push({ templateId: tpl.id, saved: savedAssign });
          }
        }

        // Apply state updates only after all calls succeed
        setDisplays((prev) => prev.map((d) => (d.id === displayId ? updated : d)));
        setAssignments((prev) => {
          let next = viewTypeChanged ? prev.filter((a) => a.displayId !== displayId) : prev;
          for (const upd of nextAssignmentUpdates) {
            if (!upd.saved) {
              next = next.filter(
                (a) => !(a.displayId === displayId && a.templateId === upd.templateId)
              );
            } else {
              const saved = upd.saved;
              const exists = next.some(
                (a) => a.displayId === displayId && a.templateId === upd.templateId
              );
              next = exists
                ? next.map((a) =>
                    a.displayId === displayId && a.templateId === upd.templateId ? saved : a
                  )
                : [...next, saved];
            }
          }
          return next;
        });

        setFormState(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setFormError(msg);
      if (partialMutationStarted) {
        await load();
      }
    } finally {
      setSavingForm(false);
    }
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

  const formatLanguageName = (code: string) => {
    const found = BUNDLED_DISPLAY_LANGUAGES.find((l) => l.code === code);
    return found ? `${found.nativeName} (${found.code.toUpperCase()})` : code.toUpperCase();
  };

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
          {/* Top Action Bar */}
          <div className="flex flex-wrap items-center justify-end gap-3">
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

          {errorMsg && (
            <NoticeBanner tone="danger">{errorMsg}</NoticeBanner>
          )}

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
                      {/* Concise configuration overview */}
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-card-sub)] px-3.5 py-2.5">
                          <div className="text-[11px] font-bold tracking-[0.08em] text-[var(--ink-muted)] uppercase">
                            {t('displaysPage.viewTypeLabel')}
                          </div>
                          <div className="mt-0.5 text-[14px] font-bold text-[var(--ink-primary)]">
                            {t(`displaysPage.viewTypes.${disp.viewType}`)}
                          </div>
                        </div>

                        <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-card-sub)] px-3.5 py-2.5">
                          <div className="flex items-center gap-1 text-[11px] font-bold tracking-[0.08em] text-[var(--ink-muted)] uppercase">
                            <Globe className="h-3 w-3" />
                            <span>{t('displaysPage.languageLabel')}</span>
                          </div>
                          <div className="mt-0.5 text-[14px] font-bold text-[var(--ink-primary)]">
                            {formatLanguageName(disp.language)}
                          </div>
                        </div>
                      </div>

                      {/* Target Client row (for single_client or client-filtered focus) */}
                      {(disp.viewType === 'single_client' ||
                        disp.viewType === 'current_item_focus') && (
                        <div className="flex items-center justify-between gap-2 rounded-[12px] border border-[var(--role-client-border)] bg-[var(--role-client-soft)] px-3.5 py-2.5">
                          <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[var(--role-client-deep)]">
                            <User className="h-3.5 w-3.5 text-[var(--role-client)]" />
                            <span>
                              {disp.viewType === 'single_client'
                                ? t('displaysPage.targetClientLabel')
                                : t('displaysPage.targetClientOptionalLabel')}
                            </span>
                          </span>
                          <span className="text-[13.5px] font-extrabold text-[var(--ink-primary)]">
                            {targetClient
                              ? targetClient.name
                              : disp.viewType === 'single_client'
                                ? t('displaysPage.noClientSelected')
                                : t('displaysPage.allClientsGroupOption')}
                          </span>
                        </div>
                      )}

                      {/* Quiet secondary properties line */}
                      <div className="flex flex-col gap-1.5 px-0.5 text-[13px] font-medium text-[var(--ink-secondary)]">
                        {(disp.viewType === 'group_overview' ||
                          disp.viewType === 'custom_sections') && (
                          <span className="inline-flex items-center gap-1.5">
                            <Layers className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                            <span>
                              {t(`displaysPage.layouts.${disp.viewConfig.layoutMode}`)} ·{' '}
                              {t(
                                `displaysPage.windows.${disp.viewConfig.chronologyWindowMode}`
                              )}
                            </span>
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1.5">
                          <Type className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                          <span>
                            {disp.viewConfig.showCardLabels
                              ? t('displaysPage.showCardLabelsLabel')
                              : t('displaysPage.cardLabelsHiddenBadge')}
                          </span>
                        </span>
                        {activeOverrideCount > 0 && (
                          <span className="rounded-[7px] border border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)] px-2 py-0.5 text-[11.5px] font-bold text-[var(--brand-petrol-deep)]">
                            {t('displaysPage.templateOverrideToggle')} ({activeOverrideCount})
                          </span>
                        )}
                      </div>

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
                        variant="secondary"
                        size="sm"
                        iconLeft={<Pencil className="h-4 w-4" />}
                        aria-label={`${t('templates.editTemplateBtn')}: ${disp.name}`}
                        onClick={() => openEditModal(disp)}
                        className="min-h-[44px]"
                      >
                        {t('templates.editTemplateBtn')}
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
        </main>
      </div>

      {/* Create / Edit Display Modal */}
      <ModalShell
        open={formState !== null}
        onClose={() => {
          if (!savingForm) setFormState(null);
        }}
        size="md"
        title={
          formState?.mode === 'edit'
            ? `${formState.name || t('displaysPage.title')} – ${t('templates.editTemplateBtn')}`
            : t('displaysPage.createTitle')
        }
        subtitle={t('displaysPage.subtitle')}
        headerIcon={<Monitor className="h-5 w-5" />}
        headerIconTone="petrol"
        closeLabel={t('common.close')}
        bodyClassName="p-5 sm:p-6"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={savingForm}
              onClick={() => setFormState(null)}
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              type="submit"
              form="display-config-form"
              loading={savingForm}
              disabled={!formState?.name.trim()}
            >
              {formState?.mode === 'edit'
                ? t('common.save')
                : t('displaysPage.createSubmit')}
            </Button>
          </>
        }
      >
        {formState && (
          <form
            id="display-config-form"
            onSubmit={(e) => void handleFormSubmit(e)}
            className="space-y-4"
          >
            {formError && <NoticeBanner tone="danger">{formError}</NoticeBanner>}
            <FormField
              label={t('displaysPage.nameLabel')}
              htmlFor="display-form-name"
              required
            >
              <TextInput
                id="display-form-name"
                required
                value={formState.name}
                onChange={(e) =>
                  setFormState((prev) =>
                    prev ? { ...prev, name: e.target.value } : prev
                  )
                }
                placeholder={t('displaysPage.namePlaceholder')}
              />
            </FormField>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label={t('displaysPage.viewTypeLabel')}
                htmlFor="display-form-viewtype"
              >
                <SelectField
                  id="display-form-viewtype"
                  value={formState.viewType}
                  onChange={(e) => {
                    const nextType = e.target.value as ViewType;
                    const defaults = getDefaultViewConfig(nextType);
                    setFormState((prev) =>
                      prev
                        ? {
                            ...prev,
                            viewType: nextType,
                            layoutMode: defaults.layoutMode,
                            chronologyWindowMode: defaults.chronologyWindowMode,
                            includedSections: defaults.includedSections,
                          }
                        : prev
                    );
                  }}
                >
                  <option value="group_overview">
                    {t('displaysPage.viewTypes.group_overview')}
                  </option>
                  <option value="single_client">
                    {t('displaysPage.viewTypes.single_client')}
                  </option>
                  <option value="current_item_focus">
                    {t('displaysPage.viewTypes.current_item_focus')}
                  </option>
                  <option value="custom_sections">
                    {t('displaysPage.viewTypes.custom_sections')}
                  </option>
                </SelectField>
              </FormField>

              <FormField
                label={t('displaysPage.languageLabel')}
                htmlFor="display-form-language"
              >
                <SelectField
                  id="display-form-language"
                  value={formState.languageChoice}
                  onChange={(e) =>
                    setFormState((prev) =>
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

            {formState.languageChoice === '__custom__' && (
              <FormField
                label={t('displaysPage.customLanguageOption')}
                htmlFor="display-form-custom-lang"
              >
                <TextInput
                  id="display-form-custom-lang"
                  value={formState.customLanguage}
                  onChange={(e) =>
                    setFormState((prev) =>
                      prev ? { ...prev, customLanguage: e.target.value } : prev
                    )
                  }
                  placeholder={t('displaysPage.customLanguagePlaceholder')}
                />
              </FormField>
            )}

            {(formState.viewType === 'single_client' ||
              formState.viewType === 'current_item_focus') && (
              <div className="rounded-[14px] border border-[var(--role-client-border)] bg-[var(--role-client-soft)] p-4">
                <FormField
                  label={
                    formState.viewType === 'single_client'
                      ? t('displaysPage.targetClientLabel')
                      : t('displaysPage.targetClientOptionalLabel')
                  }
                  htmlFor="display-form-client"
                >
                  <SelectField
                    id="display-form-client"
                    value={formState.targetClientId}
                    onChange={(e) =>
                      setFormState((prev) =>
                        prev ? { ...prev, targetClientId: e.target.value } : prev
                      )
                    }
                  >
                    <option value="">
                      {formState.viewType === 'single_client'
                        ? t('displaysPage.noClientSelected')
                        : t('displaysPage.allClientsGroupOption')}
                    </option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </SelectField>
                </FormField>
              </div>
            )}

            {(formState.viewType === 'group_overview' ||
              formState.viewType === 'custom_sections') && (
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  label={t('displaysPage.layoutLabel')}
                  htmlFor="display-form-layout"
                >
                  <SelectField
                    id="display-form-layout"
                    value={formState.layoutMode}
                    onChange={(e) =>
                      setFormState((prev) =>
                        prev
                          ? {
                              ...prev,
                              layoutMode: e.target.value as ViewLayoutMode,
                            }
                          : prev
                      )
                    }
                  >
                    <option value="tv_landscape">
                      {t('displaysPage.layouts.tv_landscape')}
                    </option>
                    <option value="standard">
                      {t('displaysPage.layouts.standard')}
                    </option>
                    <option value="tablet_portrait">
                      {t('displaysPage.layouts.tablet_portrait')}
                    </option>
                  </SelectField>
                </FormField>

                <FormField
                  label={t('displaysPage.windowLabel')}
                  htmlFor="display-form-window"
                >
                  <SelectField
                    id="display-form-window"
                    value={formState.chronologyWindowMode}
                    onChange={(e) =>
                      setFormState((prev) =>
                        prev
                          ? {
                              ...prev,
                              chronologyWindowMode: e.target.value as
                                | 'full'
                                | 'current_and_next',
                            }
                          : prev
                      )
                    }
                  >
                    <option value="current_and_next">
                      {t('displaysPage.windows.current_and_next')}
                    </option>
                    <option value="full">
                      {t('displaysPage.windows.full')}
                    </option>
                  </SelectField>
                </FormField>
              </div>
            )}

            {formState.viewType === 'custom_sections' && (
              <Card variant="well" padding="sm">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <span className="text-[12.5px] font-bold text-[var(--ink-primary)]">
                    {t('displaysPage.sectionsLabel')}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'chronology', label: t('wizard.sectionChronology') },
                        { id: 'plan_info', label: t('wizard.sectionPlanInfo') },
                      ] as Array<{ id: SlotSection; label: string }>
                    ).map((sec) => {
                      const checked = formState.includedSections.includes(sec.id);
                      return (
                        <Button
                          key={sec.id}
                          size="sm"
                          variant={checked ? 'primary' : 'secondary'}
                          onClick={() =>
                            setFormState((prev) => {
                              if (!prev) return prev;
                              const nextSections = checked
                                ? prev.includedSections.filter((s) => s !== sec.id)
                                : [...prev.includedSections, sec.id];
                              return { ...prev, includedSections: nextSections };
                            })
                          }
                        >
                          {sec.label}
                        </Button>
                      );
                    })}
                  </div>
                </div>
              </Card>
            )}

            {/* Show Card Labels Toggle */}
            <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-card-sub)] px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <Type className="h-4 w-4 shrink-0 text-[var(--brand-petrol)]" />
                <div className="min-w-0">
                  <div className="text-[14px] font-bold text-[var(--ink-primary)]">
                    {t('displaysPage.showCardLabelsLabel')}
                  </div>
                  <div className="text-[12.5px] font-medium text-[var(--ink-secondary)]">
                    {formState.showCardLabels
                      ? t('displaysPage.showCardLabelsOnHint')
                      : t('displaysPage.showCardLabelsOffHint')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={formState.showCardLabels}
                aria-label={t('displaysPage.showCardLabelsLabel')}
                onClick={() =>
                  setFormState((prev) =>
                    prev ? { ...prev, showCardLabels: !prev.showCardLabels } : prev
                  )
                }
                className="inline-flex min-h-[44px] min-w-[52px] shrink-0 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-petrol)] focus-visible:ring-offset-2"
              >
                <span
                  className={`relative inline-flex h-7 w-12 items-center rounded-full border transition-colors ${
                    formState.showCardLabels
                      ? 'border-[var(--brand-petrol-deep)] bg-[var(--brand-petrol)]'
                      : 'border-[#BFB29A] bg-[#D9CEBC]'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-[#FFFDF8] shadow-xs transition-transform ${
                      formState.showCardLabels ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>
            </div>

            {/* Optional Per-Template Special View Overrides (Edit Mode) */}
            {formState.mode === 'edit' && views.length > 0 && (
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
                        htmlFor={`display-override-${tpl.id}`}
                      >
                        <SelectField
                          id={`display-override-${tpl.id}`}
                          value={formState.templateOverrides[tpl.id] ?? ''}
                          onChange={(e) =>
                            setFormState((prev) =>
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

      {/* Universal Delete Confirmation Dialog */}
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

      <AppInstallGuideModal
        open={showInstallGuide}
        onClose={() => setShowInstallGuide(false)}
      />
    </div>
  );
}
