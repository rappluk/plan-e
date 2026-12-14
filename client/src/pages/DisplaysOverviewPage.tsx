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
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  Monitor,
  Pencil,
  Plus,
  RotateCcw,
  Smartphone,
  Trash2,
  Type,
  User,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AdminHeader } from '../components/AdminHeader';
import { AppInstallGuideModal } from '../components/AppInstallGuideModal';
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

export function DisplaysOverviewPage() {
  const { t } = useTranslation();
  const [displays, setDisplays] = useState<Display[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [views, setViews] = useState<TemplateView[]>([]);
  const [assignments, setAssignments] = useState<DisplayViewAssignment[]>([]);
  const [clients, setClients] = useState<Person[]>([]);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savingDisplayId, setSavingDisplayId] = useState<string | null>(null);
  const [devTime, setDevTime] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create Display Form
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newViewType, setNewViewType] = useState<ViewType>('group_overview');
  const [newLanguage, setNewLanguage] = useState<string>('de');
  const [newTargetClientId, setNewTargetClientId] = useState<string>('');
  const [newShowCardLabels, setNewShowCardLabels] = useState<boolean>(true);
  const [creating, setCreating] = useState(false);

  // Inline rename / delete / custom language / special overrides per card
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [customLangInputByDisplay, setCustomLangInputByDisplay] = useState<
    Record<string, string>
  >({});
  const [expandedOverrides, setExpandedOverrides] = useState<Set<string>>(new Set());
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  const load = useCallback(async () => {
    const boot = await fetchBootstrap();
    setDisplays(boot.displays);
    setTemplates(boot.templates);
    setViews(boot.views);
    setAssignments(boot.displayAssignments ?? []);
    setClients(boot.people.filter((p) => isClientEligibleForDuties(p)));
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

  const buildDisplayHref = (displayId: string) => {
    const base = `/display/${displayId}`;
    if (import.meta.env.DEV && devTime) {
      return `${base}?time=${encodeURIComponent(devTime)}`;
    }
    return base;
  };

  const copyDisplayUrl = async (displayId: string) => {
    const fullUrl = `${window.location.origin}${buildDisplayHref(displayId)}`;
    await navigator.clipboard.writeText(fullUrl);
    setCopiedId(displayId);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  const applyDisplayUpdate = async (
    displayId: string,
    patch: Parameters<typeof updateDisplay>[1]
  ) => {
    setSavingDisplayId(displayId);
    setErrorMsg(null);
    try {
      const updated = await updateDisplay(displayId, patch);
      setDisplays((prev) => prev.map((d) => (d.id === displayId ? updated : d)));
      if (patch.viewType !== undefined || patch.viewConfig !== undefined) {
        setAssignments((prev) => prev.filter((a) => a.displayId !== displayId));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingDisplayId(null);
    }
  };

  const handleCreateDisplay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setErrorMsg(null);
    try {
      const created = await createDisplay({
        name: newName.trim(),
        viewType: newViewType,
        language: newLanguage.trim() || 'de',
        viewConfig: {
          showCardLabels: newShowCardLabels,
        },
        targetClientId:
          newViewType === 'single_client' || newViewType === 'current_item_focus'
            ? newTargetClientId || null
            : null,
      });
      setDisplays((prev) => [...prev, created]);
      setNewName('');
      setNewTargetClientId('');
      setNewShowCardLabels(true);
      setShowCreate(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteDisplay = async (displayId: string) => {
    setSavingDisplayId(displayId);
    setErrorMsg(null);
    try {
      await deleteDisplay(displayId);
      setDisplays((prev) => prev.filter((d) => d.id !== displayId));
      setConfirmDeleteId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingDisplayId(null);
    }
  };

  const handleTemplateOverrideChange = async (
    display: Display,
    templateId: string,
    viewId: string
  ) => {
    setSavingDisplayId(display.id);
    setErrorMsg(null);
    try {
      if (!viewId) {
        await deleteDisplayAssignment(display.id, templateId);
        setAssignments((prev) =>
          prev.filter(
            (a) => !(a.displayId === display.id && a.templateId === templateId)
          )
        );
      } else {
        const updated = await updateDisplayAssignment(display.id, {
          templateId,
          viewId,
          targetClientId: display.targetClientId,
        });
        setAssignments((prev) => {
          const exists = prev.some(
            (a) => a.displayId === display.id && a.templateId === templateId
          );
          return exists
            ? prev.map((a) =>
                a.displayId === display.id && a.templateId === templateId ? updated : a
              )
            : [...prev, updated];
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingDisplayId(null);
    }
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-50">
      <AdminHeader
        backTo="/admin/system"
        backLabel={t('dashboard.backToAdminArea')}
        title={t('displaysPage.title')}
        subtitle={t('displaysPage.subtitle')}
      />

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={() => setShowInstallGuide(true)}
            className="inline-flex items-center gap-2 rounded-2xl border-2 border-teal-200 bg-teal-50 px-4 py-2.5 text-sm font-bold text-teal-800 shadow-xs hover:bg-teal-100"
          >
            <Smartphone className="h-4 w-4" />
            <span>{t('pwa.openGuideBtn')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreate((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            <span>{t('displaysPage.createDisplayBtn')}</span>
          </button>
        </div>
        {errorMsg && (
          <div className="rounded-2xl border-2 border-rose-300 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800">
            {errorMsg}
          </div>
        )}

        {showCreate && (
          <form
            onSubmit={(e) => void handleCreateDisplay(e)}
            className="space-y-4 rounded-3xl border-2 border-slate-300 bg-white p-6 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-slate-900">
                {t('displaysPage.createTitle')}
              </h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                  {t('displaysPage.nameLabel')}
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={t('displaysPage.namePlaceholder')}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                  {t('displaysPage.viewTypeLabel')}
                </label>
                <select
                  value={newViewType}
                  onChange={(e) => setNewViewType(e.target.value as ViewType)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900"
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
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                  {t('displaysPage.languageLabel')}
                </label>
                <select
                  value={newLanguage}
                  onChange={(e) => setNewLanguage(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900"
                >
                  {BUNDLED_DISPLAY_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.nativeName} ({lang.code.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>

              {(newViewType === 'single_client' ||
                newViewType === 'current_item_focus') && (
                <div>
                  <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                    {newViewType === 'single_client'
                      ? t('displaysPage.targetClientLabel')
                      : t('displaysPage.targetClientOptionalLabel')}
                  </label>
                  <select
                    value={newTargetClientId}
                    onChange={(e) => setNewTargetClientId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900"
                  >
                    <option value="">
                      {newViewType === 'single_client'
                        ? t('displaysPage.noClientSelected')
                        : t('displaysPage.allClientsGroupOption')}
                    </option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <Type className="h-4 w-4 shrink-0 text-slate-600" />
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-slate-900">
                    {t('displaysPage.showCardLabelsLabel')}
                  </div>
                  <div className="text-xs font-medium text-slate-500">
                    {newShowCardLabels
                      ? t('displaysPage.showCardLabelsOnHint')
                      : t('displaysPage.showCardLabelsOffHint')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={newShowCardLabels}
                aria-label={t('displaysPage.showCardLabelsLabel')}
                onClick={() => setNewShowCardLabels((prev) => !prev)}
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                  newShowCardLabels ? 'bg-slate-900' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                    newShowCardLabels ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creating || !newName.trim()}
                className="inline-flex items-center gap-2 rounded-2xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>{t('displaysPage.createSubmit')}</span>
              </button>
            </div>
          </form>
        )}

        {import.meta.env.DEV && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50/70 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-black tracking-wide text-amber-900 uppercase">
                <Clock className="h-4 w-4" />
                <span>{t('displaysPage.devClockTitle')}</span>
              </span>
              <input
                type="time"
                value={devTime}
                onChange={(e) => setDevTime(e.target.value)}
                aria-label={t('displaysPage.devClockTitle')}
                className="rounded-xl border border-amber-300 bg-white px-2.5 py-1 text-sm font-bold text-slate-900 tabular-nums"
              />
              <div className="flex flex-wrap gap-1.5">
                {DEV_TIME_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDevTime(preset)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-extrabold tabular-nums transition ${
                      devTime === preset
                        ? 'bg-amber-600 text-white'
                        : 'border border-amber-200 bg-white text-amber-950 hover:bg-amber-100'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {devTime && (
              <button
                type="button"
                onClick={() => setDevTime('')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1 text-xs font-extrabold text-amber-900 hover:bg-amber-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t('displaysPage.devClockRealtime')}</span>
              </button>
            )}
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-2">
          {displays.map((disp) => {
            const isOnline = (disp.onlineCount ?? 0) > 0;
            const displayHref = buildDisplayHref(disp.id);
            const isBundledLang = BUNDLED_CODES.has(disp.language);
            const customLangDraft =
              customLangInputByDisplay[disp.id] ?? (isBundledLang ? '' : disp.language);
            const showCustomLangInput =
              !isBundledLang || customLangInputByDisplay[disp.id] !== undefined;
            const overridesOpen = expandedOverrides.has(disp.id);

            const hasAnyTemplateOverride = templates.some((tpl) =>
              assignmentsByKey.has(`${disp.id}:${tpl.id}`)
            );

            return (
              <div
                key={disp.id}
                className="flex flex-col justify-between gap-5 rounded-3xl border-2 border-slate-200 bg-white p-6 shadow-xs"
              >
                <div className="space-y-4">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-4">
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-white">
                        <Monitor className="h-8 w-8" />
                      </div>
                      <div className="min-w-0">
                        {renamingId === disp.id ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              className="w-44 rounded-xl border border-slate-300 px-2.5 py-1 text-base font-black text-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (renameDraft.trim()) {
                                  void applyDisplayUpdate(disp.id, {
                                    name: renameDraft.trim(),
                                  });
                                }
                                setRenamingId(null);
                              }}
                              className="rounded-lg bg-emerald-600 p-1.5 text-white hover:bg-emerald-700"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingId(null)}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <h2 className="truncate text-xl font-black text-slate-900">
                              {disp.name}
                            </h2>
                            <button
                              type="button"
                              title={t('displaysPage.renameBtn')}
                              onClick={() => {
                                setRenamingId(disp.id);
                                setRenameDraft(disp.name);
                              }}
                              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}

                        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                          <span
                            className={`inline-block h-3 w-3 rounded-full ${
                              isOnline ? 'bg-emerald-500' : 'bg-slate-300'
                            }`}
                          />
                          <span className="font-semibold">
                            {isOnline
                              ? `${t('common.online')} (${disp.onlineCount})`
                              : t('common.offline')}
                          </span>
                          <code className="inline-block rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                            {displayHref}
                          </code>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {savingDisplayId === disp.id && (
                        <span className="text-xs font-bold text-blue-700">
                          {t('displaysPage.savingAssignment')}
                        </span>
                      )}
                      {confirmDeleteId === disp.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDeleteDisplay(disp.id)}
                            className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-rose-700"
                          >
                            {t('displaysPage.deleteConfirm')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold text-slate-600"
                          >
                            {t('common.cancel')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          title={t('displaysPage.deleteBtn')}
                          onClick={() => setConfirmDeleteId(disp.id)}
                          className="rounded-xl p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Primary Model A Controls: View Type + Language */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                        {t('displaysPage.viewTypeLabel')}
                      </label>
                      <select
                        value={disp.viewType}
                        disabled={savingDisplayId === disp.id}
                        onChange={(e) => {
                          const nextType = e.target.value as ViewType;
                          void applyDisplayUpdate(disp.id, {
                            viewType: nextType,
                            viewConfig: {
                              ...getDefaultViewConfig(nextType),
                              showCardLabels: disp.viewConfig.showCardLabels,
                            },
                          });
                        }}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900"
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
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 flex items-center gap-1 text-xs font-extrabold tracking-wide text-slate-500 uppercase">
                        <Globe className="h-3.5 w-3.5" />
                        <span>{t('displaysPage.languageLabel')}</span>
                      </label>
                      <select
                        value={showCustomLangInput ? '__custom__' : disp.language}
                        disabled={savingDisplayId === disp.id}
                        onChange={(e) => {
                          if (e.target.value === '__custom__') {
                            setCustomLangInputByDisplay((prev) => ({
                              ...prev,
                              [disp.id]: isBundledLang ? '' : disp.language,
                            }));
                          } else {
                            setCustomLangInputByDisplay((prev) => {
                              const next = { ...prev };
                              delete next[disp.id];
                              return next;
                            });
                            void applyDisplayUpdate(disp.id, {
                              language: e.target.value,
                            });
                          }
                        }}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900"
                      >
                        {BUNDLED_DISPLAY_LANGUAGES.map((lang) => (
                          <option key={lang.code} value={lang.code}>
                            {lang.nativeName} ({lang.code.toUpperCase()})
                          </option>
                        ))}
                        <option value="__custom__">
                          {t('displaysPage.customLanguageOption')}
                        </option>
                      </select>

                      {showCustomLangInput && (
                        <div className="mt-2 flex items-center gap-1.5">
                          <input
                            type="text"
                            value={customLangDraft}
                            onChange={(e) =>
                              setCustomLangInputByDisplay((prev) => ({
                                ...prev,
                                [disp.id]: e.target.value,
                              }))
                            }
                            placeholder={t('displaysPage.customLanguagePlaceholder')}
                            className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-900"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const cleaned = customLangDraft.trim().toLowerCase();
                              if (cleaned.length >= 2) {
                                void applyDisplayUpdate(disp.id, { language: cleaned });
                              }
                            }}
                            className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
                          >
                            OK
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Target Client Selector (Single Client & Focus) */}
                  {(disp.viewType === 'single_client' ||
                    disp.viewType === 'current_item_focus') && (
                    <div className="rounded-2xl border border-blue-200 bg-sky-50/60 p-3.5">
                      <label className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold tracking-wide text-blue-900 uppercase">
                        <User className="h-3.5 w-3.5" />
                        <span>
                          {disp.viewType === 'single_client'
                            ? t('displaysPage.targetClientLabel')
                            : t('displaysPage.targetClientOptionalLabel')}
                        </span>
                      </label>
                      <select
                        value={disp.targetClientId ?? ''}
                        disabled={savingDisplayId === disp.id}
                        onChange={(e) =>
                          void applyDisplayUpdate(disp.id, {
                            targetClientId: e.target.value || null,
                          })
                        }
                        className="w-full rounded-xl border border-blue-200 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:border-blue-500 focus:outline-none"
                      >
                        <option value="">
                          {disp.viewType === 'single_client'
                            ? t('displaysPage.noClientSelected')
                            : t('displaysPage.allClientsGroupOption')}
                        </option>
                        {clients.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Card Text Labels Toggle (All View Types) */}
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Type className="h-4 w-4 shrink-0 text-slate-600" />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-800">
                          {t('displaysPage.showCardLabelsLabel')}
                        </div>
                        <div className="truncate text-[11px] font-medium text-slate-500">
                          {disp.viewConfig.showCardLabels
                            ? t('displaysPage.showCardLabelsOnHint')
                            : t('displaysPage.showCardLabelsOffHint')}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={disp.viewConfig.showCardLabels}
                      aria-label={t('displaysPage.showCardLabelsLabel')}
                      disabled={savingDisplayId === disp.id}
                      onClick={() =>
                        void applyDisplayUpdate(disp.id, {
                          viewConfig: {
                            showCardLabels: !disp.viewConfig.showCardLabels,
                          },
                        })
                      }
                      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:opacity-50 ${
                        disp.viewConfig.showCardLabels ? 'bg-slate-900' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                          disp.viewConfig.showCardLabels ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Contextual Layout/Window */}
                  {(disp.viewType === 'group_overview' ||
                    disp.viewType === 'custom_sections') && (
                    <div className="flex flex-wrap items-center gap-2.5">
                      <select
                        aria-label={t('displaysPage.layoutLabel')}
                        value={disp.viewConfig.layoutMode}
                        onChange={(e) =>
                          void applyDisplayUpdate(disp.id, {
                            viewConfig: {
                              layoutMode: e.target.value as ViewLayoutMode,
                            },
                          })
                        }
                        className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-800"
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
                      </select>

                      <select
                        aria-label={t('displaysPage.windowLabel')}
                        value={disp.viewConfig.chronologyWindowMode}
                        onChange={(e) =>
                          void applyDisplayUpdate(disp.id, {
                            viewConfig: {
                              chronologyWindowMode: e.target.value as
                                | 'full'
                                | 'current_and_next',
                            },
                          })
                        }
                        className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-800"
                      >
                        <option value="current_and_next">
                          {t('displaysPage.windows.current_and_next')}
                        </option>
                        <option value="full">
                          {t('displaysPage.windows.full')}
                        </option>
                      </select>
                    </div>
                  )}

                  {disp.viewType === 'custom_sections' && (
                    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                      <span className="text-xs font-extrabold text-slate-500 uppercase">
                        {t('displaysPage.sectionsLabel')}:
                      </span>
                      {(
                        [
                          { id: 'chronology', label: t('wizard.sectionChronology') },
                          { id: 'plan_info', label: t('wizard.sectionPlanInfo') },
                        ] as Array<{ id: SlotSection; label: string }>
                      ).map((sec) => {
                        const checked = disp.viewConfig.includedSections.includes(sec.id);
                        return (
                          <button
                            key={sec.id}
                            type="button"
                            onClick={() => {
                              const nextSections = checked
                                ? disp.viewConfig.includedSections.filter((s) => s !== sec.id)
                                : [...disp.viewConfig.includedSections, sec.id];
                              void applyDisplayUpdate(disp.id, {
                                viewConfig: { includedSections: nextSections },
                              });
                            }}
                            className={`rounded-xl border px-2.5 py-1 text-xs font-bold ${
                              checked
                                ? 'border-slate-900 bg-slate-900 text-white'
                                : 'border-slate-300 bg-white text-slate-700'
                            }`}
                          >
                            {sec.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Optional Per-Template Special View Overrides */}
                  {views.length > 0 && (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedOverrides((prev) => {
                            const next = new Set(prev);
                            if (next.has(disp.id)) next.delete(disp.id);
                            else next.add(disp.id);
                            return next;
                          })
                        }
                        className="flex w-full items-center justify-between text-xs font-bold text-slate-600 hover:text-slate-900"
                      >
                        <span className="flex items-center gap-1.5">
                          {overridesOpen ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                          <span>{t('displaysPage.templateOverrideToggle')}</span>
                          {hasAnyTemplateOverride && (
                            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-extrabold text-blue-800">
                              Aktiv
                            </span>
                          )}
                        </span>
                      </button>

                      {overridesOpen && (
                        <div className="mt-3 space-y-2 border-t border-slate-200 pt-2.5">
                          {templates.map((tpl) => {
                            const tplViews = viewsByTemplateId.get(tpl.id) ?? [];
                            if (tplViews.length === 0) return null;
                            const currentAssign = assignmentsByKey.get(
                              `${disp.id}:${tpl.id}`
                            );
                            return (
                              <div
                                key={tpl.id}
                                className="flex items-center justify-between gap-2"
                              >
                                <span className="truncate text-xs font-bold text-slate-700">
                                  {tpl.name}
                                </span>
                                <select
                                  value={currentAssign?.viewId ?? ''}
                                  onChange={(e) =>
                                    void handleTemplateOverrideChange(
                                      disp,
                                      tpl.id,
                                      e.target.value
                                    )
                                  }
                                  className="max-w-[230px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-800"
                                >
                                  <option value="">
                                    {t('displaysPage.templateOverrideDefault')}
                                  </option>
                                  {tplViews.map((v) => (
                                    <option key={v.id} value={v.id}>
                                      {v.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Action Footer */}
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => void copyDisplayUrl(disp.id)}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-100"
                  >
                    <Copy className="h-4 w-4" />
                    <span>
                      {copiedId === disp.id
                        ? t('dashboard.copied')
                        : t('dashboard.copyUrl')}
                    </span>
                  </button>
                  <Link
                    to={displayHref}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800"
                  >
                    <span>{t('dashboard.openDisplay')}</span>
                    <ExternalLink className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
        </main>
      </div>

      <AppInstallGuideModal
        open={showInstallGuide}
        onClose={() => setShowInstallGuide(false)}
      />
    </div>
  );
}
