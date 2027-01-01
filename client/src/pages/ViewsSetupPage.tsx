import {
  BUILT_IN_VIEW_PRESETS,
  deriveCompositionCapabilities,
  resolveEffectiveViewComposition,
  type DailyPlan,
  type Display,
  type Duty,
  type Person,
  type SavedViewPreset,
  type SymbolItem,
  type Template,
  type TemplateViewConfig,
  type ViewType,
} from '@plan-e/shared';
import {
  Copy,
  EyeOff,
  Layers,
  Monitor,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { AdminHeader } from '../components/AdminHeader';
import { ViewCustomizerModal } from '../components/ViewCustomizerModal';
import {
  Button,
  Card,
  ConfirmDialog,
  NoticeBanner,
} from '../components/ui';
import {
  createSavedView,
  deleteSavedView,
  fetchBootstrap,
  updateSavedView,
} from '../lib/api';

type ViewsCustomizerTarget =
  | { kind: 'saved_view'; savedViewId: string }
  | { kind: 'new_saved_view' };

export function ViewsSetupPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();

  const [savedViews, setSavedViews] = useState<SavedViewPreset[]>([]);
  const [displays, setDisplays] = useState<Display[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [symbols, setSymbols] = useState<SymbolItem[]>([]);
  const [duties, setDuties] = useState<Duty[]>([]);
  const [todayDate, setTodayDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [todayPlan, setTodayPlan] = useState<DailyPlan | null>(null);

  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [customizerTarget, setCustomizerTarget] =
    useState<ViewsCustomizerTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SavedViewPreset | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

  const isAnyModalOpen = customizerTarget !== null || deleteTarget !== null;
  const isAnyModalOpenRef = useRef(isAnyModalOpen);
  isAnyModalOpenRef.current = isAnyModalOpen;

  const load = useCallback(async () => {
    try {
      const boot = await fetchBootstrap();
      setSavedViews(boot.savedViews ?? []);
      setDisplays(boot.displays);
      setTemplates(boot.templates);
      setPeople(boot.people);
      setSymbols(boot.symbols);
      setDuties(boot.duties);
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
    const timer = window.setInterval(() => {
      if (!isAnyModalOpenRef.current) {
        void load();
      }
    }, 6000);
    return () => window.clearInterval(timer);
  }, [load]);

  // Honor `?edit=<viewId>` deep links from Plan-Displays
  useEffect(() => {
    if (!hasLoaded) return;
    const editId = searchParams.get('edit');
    if (!editId) return;
    if (savedViews.some((sv) => sv.id === editId)) {
      setCustomizerTarget({ kind: 'saved_view', savedViewId: editId });
    }
    const next = new URLSearchParams(searchParams);
    next.delete('edit');
    setSearchParams(next, { replace: true });
  }, [hasLoaded, savedViews, searchParams, setSearchParams]);

  const linkedDisplaysByViewId = useMemo(() => {
    const map = new Map<string, Display[]>();
    for (const d of displays) {
      if (!d.linkedViewId) continue;
      const list = map.get(d.linkedViewId) ?? [];
      list.push(d);
      map.set(d.linkedViewId, list);
    }
    return map;
  }, [displays]);

  const newViewDefaults = useMemo(() => {
    const base = BUILT_IN_VIEW_PRESETS[0];
    return { viewType: base.viewType, config: base.config };
  }, []);

  const customizerSavedView = useMemo(
    () =>
      customizerTarget?.kind === 'saved_view'
        ? (savedViews.find((sv) => sv.id === customizerTarget.savedViewId) ?? null)
        : null,
    [customizerTarget, savedViews]
  );

  const handleSaveSavedView = async (
    savedViewId: string | null,
    data: {
      name: string;
      description: string;
      viewType: ViewType;
      config: TemplateViewConfig;
    }
  ) => {
    if (savedViewId) {
      const updated = await updateSavedView(savedViewId, {
        name: data.name,
        description: data.description,
        viewType: data.viewType,
        config: data.config,
      });
      setSavedViews((prev) =>
        prev.map((sv) => (sv.id === savedViewId ? updated : sv))
      );
    } else {
      const created = await createSavedView({
        name: data.name,
        description: data.description,
        viewType: data.viewType,
        config: data.config,
      });
      setSavedViews((prev) => [...prev, created]);
    }
  };

  const handleDuplicate = async (sv: SavedViewPreset) => {
    setDuplicatingId(sv.id);
    setErrorMsg(null);
    try {
      const created = await createSavedView({
        name: `${sv.name}${t('displaysPage.savedViewDuplicateSuffix')}`,
        description: sv.description ?? '',
        viewType: sv.viewType,
        config: sv.config,
      });
      setSavedViews((prev) => [...prev, created]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setDuplicatingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const deletedId = deleteTarget.id;
    setDeleting(true);
    setErrorMsg(null);
    try {
      await deleteSavedView(deletedId);
      setSavedViews((prev) => prev.filter((sv) => sv.id !== deletedId));
      setDisplays((prev) =>
        prev.map((d) =>
          d.linkedViewId === deletedId ? { ...d, linkedViewId: null } : d
        )
      );
      setDeleteTarget(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="bg-magnet-dots flex h-dvh flex-col overflow-hidden text-[var(--ink-primary)]">
      <AdminHeader
        backTo="/admin/system"
        backLabel={t('dashboard.backToAdminArea')}
        title={t('viewsPage.title')}
        subtitle={t('viewsPage.subtitle')}
      />

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        <main className="mx-auto max-w-6xl space-y-6 px-5 py-7 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <NoticeBanner tone="info" className="min-w-[260px] flex-1">
              {t('viewsPage.hint')}
            </NoticeBanner>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                to="/admin/displays"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] border-[1.5px] border-[var(--border-default)] bg-[var(--bg-card)] px-4 text-sm font-bold text-[var(--ink-primary)] shadow-[0_2px_0_#D8CCB6] transition hover:border-[var(--brand-petrol)] hover:bg-[var(--brand-petrol-soft)]/40"
              >
                <Monitor className="h-4 w-4 text-[var(--brand-petrol)]" />
                <span>{t('viewsPage.assignDisplaysLink')}</span>
              </Link>
              <Button
                variant="warm"
                iconLeft={<Plus className="h-4 w-4" />}
                onClick={() => setCustomizerTarget({ kind: 'new_saved_view' })}
              >
                {t('displaysPage.createSavedViewBtn')}
              </Button>
            </div>
          </div>

          {loadError && (
            <NoticeBanner
              tone="danger"
              action={
                <Button variant="secondary" size="sm" onClick={() => void load()}>
                  {t('common.retry', 'Erneut versuchen')}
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

          {hasLoaded && savedViews.length === 0 && (
            <Card variant="dashed" padding="md" className="space-y-3 p-10 text-center">
              <p className="text-[15px] font-semibold text-[var(--ink-secondary)]">
                {t('displaysPage.savedViewsEmptyHint')}
              </p>
              <div className="flex justify-center">
                <Button
                  variant="warm"
                  iconLeft={<Plus className="h-4 w-4" />}
                  onClick={() => setCustomizerTarget({ kind: 'new_saved_view' })}
                >
                  {t('displaysPage.createSavedViewBtn')}
                </Button>
              </div>
            </Card>
          )}

          {savedViews.length > 0 && (
            <div className="grid gap-4 md:grid-cols-2">
              {savedViews.map((sv) => {
                const svComp = resolveEffectiveViewComposition(sv.viewType, sv.config);
                const svCaps = deriveCompositionCapabilities(svComp);
                const linkedDisplays = linkedDisplaysByViewId.get(sv.id) ?? [];
                return (
                  <Card
                    key={sv.id}
                    variant="paper"
                    padding="md"
                    className="flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <Sparkles className="h-4 w-4 shrink-0 text-[var(--accent-honey)]" />
                            <h2 className="truncate font-display text-[19px] font-semibold text-[var(--ink-primary)]">
                              {sv.name}
                            </h2>
                          </div>
                          {sv.description && (
                            <p className="mt-0.5 text-[13px] font-medium text-[var(--ink-secondary)]">
                              {sv.description}
                            </p>
                          )}
                        </div>

                        <span
                          className={`shrink-0 rounded-[8px] border px-2.5 py-0.5 text-[11px] font-bold ${
                            linkedDisplays.length > 0
                              ? 'border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol-deep)]'
                              : 'border-[var(--border-default)] bg-[var(--bg-card-sub)] text-[var(--ink-muted)]'
                          }`}
                        >
                          {linkedDisplays.length === 0
                            ? t('displaysPage.savedViewLinkedZero')
                            : t('displaysPage.savedViewLinkedCount', {
                                count: linkedDisplays.length,
                              })}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-card-sub)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ink-secondary)]">
                          <Layers className="h-3.5 w-3.5 text-[var(--brand-petrol)]" />
                          <span>
                            {t(`viewCustomizer.archetypes.${svComp.canvasLayout}.label`)}
                          </span>
                        </span>
                        <span className="rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-card-sub)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ink-secondary)]">
                          {svComp.blocks.length === 1
                            ? t('displaysPage.summaryBlocksCount', { count: 1 })
                            : t('displaysPage.summaryBlocksCountPlural', {
                                count: svComp.blocks.length,
                              })}
                        </span>
                        {svCaps.isPureAnonymous && (
                          <span className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--sem-success-border)] bg-[var(--sem-success-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--sem-success-deep)]">
                            <EyeOff className="h-3.5 w-3.5" />
                            <span>{t('displaysPage.summaryAnonymousBadge')}</span>
                          </span>
                        )}
                      </div>

                      {linkedDisplays.length > 0 && (
                        <div className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-quiet)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)]">
                          <span className="font-bold text-[var(--ink-primary)]">
                            {t('viewsPage.usedByLabel')}:{' '}
                          </span>
                          {linkedDisplays.map((d) => d.name).join(', ')}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-hairline)] pt-3">
                      <Button
                        size="sm"
                        variant="primary"
                        iconLeft={<Pencil className="h-3.5 w-3.5" />}
                        onClick={() =>
                          setCustomizerTarget({ kind: 'saved_view', savedViewId: sv.id })
                        }
                        className="min-h-[44px]"
                      >
                        {t('displaysPage.savedViewEditBtn')}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={duplicatingId === sv.id}
                        iconLeft={<Copy className="h-3.5 w-3.5" />}
                        onClick={() => void handleDuplicate(sv)}
                        className="min-h-[44px]"
                      >
                        {t('displaysPage.savedViewDuplicateBtn')}
                      </Button>
                      <Button
                        size="sm"
                        variant="danger-soft"
                        disabled={linkedDisplays.length > 0}
                        title={
                          linkedDisplays.length > 0
                            ? t('viewsPage.deleteInUseHint', {
                                count: linkedDisplays.length,
                              })
                            : undefined
                        }
                        iconLeft={<Trash2 className="h-3.5 w-3.5" />}
                        aria-label={`${t('displaysPage.savedViewDeleteBtn')}: ${sv.name}`}
                        onClick={() => setDeleteTarget(sv)}
                        className="min-h-[44px]"
                      >
                        {t('displaysPage.savedViewDeleteBtn')}
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </main>
      </div>

      {/* Edit existing reusable view in place */}
      {customizerTarget?.kind === 'saved_view' && customizerSavedView && (
        <ViewCustomizerModal
          open={true}
          mode="saved_view"
          onClose={() => setCustomizerTarget(null)}
          linkedDisplayCount={(linkedDisplaysByViewId.get(customizerSavedView.id) ?? []).length}
          initialName={customizerSavedView.name}
          initialDescription={customizerSavedView.description ?? ''}
          initialViewType={customizerSavedView.viewType}
          initialConfig={customizerSavedView.config}
          templates={templates}
          symbols={symbols}
          people={people}
          duties={duties}
          todayDate={todayDate}
          todayPlan={todayPlan}
          savedViews={savedViews}
          onSavedViewsChange={setSavedViews}
          onSaveSavedView={(data) =>
            handleSaveSavedView(customizerSavedView.id, data)
          }
          onApplySavedViewLive={(data) =>
            handleSaveSavedView(customizerSavedView.id, data)
          }
        />
      )}

      {/* Create new reusable view (offers starting templates!) */}
      {customizerTarget?.kind === 'new_saved_view' && (
        <ViewCustomizerModal
          open={true}
          mode="new_saved_view"
          onClose={() => setCustomizerTarget(null)}
          initialName=""
          initialDescription=""
          initialViewType={newViewDefaults.viewType}
          initialConfig={newViewDefaults.config}
          templates={templates}
          symbols={symbols}
          people={people}
          duties={duties}
          todayDate={todayDate}
          todayPlan={todayPlan}
          savedViews={savedViews}
          onSavedViewsChange={setSavedViews}
          onSaveSavedView={(data) => handleSaveSavedView(null, data)}
        />
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        destructive={true}
        loading={deleting}
        title={t('viewCustomizer.presetDeleteTitle')}
        message={
          deleteTarget ? (
            <div className="space-y-2">
              <p>
                {t('viewCustomizer.presetDeleteDesc', { name: deleteTarget.name })}
              </p>
              {(linkedDisplaysByViewId.get(deleteTarget.id) ?? []).length > 0 && (
                <p className="font-semibold text-[var(--accent-honey-deep)]">
                  {t('displaysPage.savedViewDeleteLinkedWarning', {
                    count: (linkedDisplaysByViewId.get(deleteTarget.id) ?? []).length,
                  })}
                </p>
              )}
            </div>
          ) : null
        }
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
