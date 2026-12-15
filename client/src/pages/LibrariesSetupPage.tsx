import {
  KNOWN_SYMBOL_CATEGORIES,
  resolveCategoryAppearance,
  type SymbolItem,
  type SymbolLibrary,
  type SymbolReference,
} from '@plan-e/shared';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Images,
  Palette,
  Plus,
  Power,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AdminHeader } from '../components/AdminHeader';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  ConfirmDialog,
  FormField,
  ModalShell,
  NoticeBanner,
  TextInput,
} from '../components/ui';
import {
  ConflictError,
  createCustomSymbol,
  createLibrary,
  deleteLibrary,
  deleteLibraryCategoryImage,
  deleteSymbol,
  fetchAllSymbols,
  fetchLibraries,
  getLibraryExportUrl,
  importLibraryZip,
  reorderLibraries,
  replaceSymbolImage,
  updateLibrary,
  updateSymbol,
  uploadLibraryCategoryImage,
} from '../lib/api';

const LANG_SUGGESTIONS = ['en', 'tr', 'uk', 'ar', 'pl', 'fr', 'de-simple'];

interface TranslationRow {
  lang: string;
  label: string;
}

export function LibrariesSetupPage() {
  const { t } = useTranslation();
  const [libraries, setLibraries] = useState<SymbolLibrary[]>([]);
  const [allSymbols, setAllSymbols] = useState<SymbolItem[]>([]);
  const [selectedLibId, setSelectedLibId] = useState<string>('');

  // Create library form
  const [newLibName, setNewLibName] = useState('');
  const [newLibDesc, setNewLibDesc] = useState('');

  // Upload symbol form
  const [symLabel, setSymLabel] = useState('');
  const [symCat, setSymCat] = useState('activities');
  const [symSubcategory, setSymSubcategory] = useState('');
  const [symConceptKey, setSymConceptKey] = useState('');
  const [symTags, setSymTags] = useState('');
  const [symSynonyms, setSymSynonyms] = useState('');
  const [symFile, setSymFile] = useState<File | null>(null);

  // Collapsible category appearance editor
  const [categoryEditorOpen, setCategoryEditorOpen] = useState(false);

  // Edit symbol modal
  const [editingSym, setEditingSym] = useState<SymbolItem | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editCat, setEditCat] = useState('activities');
  const [editSubcategory, setEditSubcategory] = useState('');
  const [editConceptKey, setEditConceptKey] = useState('');
  const [editTags, setEditTags] = useState('');
  const [editSynonyms, setEditSynonyms] = useState('');
  const [editTranslations, setEditTranslations] = useState<TranslationRow[]>([]);

  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [conflictRefs, setConflictRefs] = useState<SymbolReference[] | null>(null);
  const [busy, setBusy] = useState(false);

  // ConfirmDialog states (zero instant deletes)
  const [pendingDeleteLibrary, setPendingDeleteLibrary] = useState<SymbolLibrary | null>(
    null
  );
  const [pendingDeleteSymbol, setPendingDeleteSymbol] = useState<SymbolItem | null>(null);
  const [pendingDeleteCategoryImage, setPendingDeleteCategoryImage] = useState<{
    libraryId: string;
    category: string;
  } | null>(null);

  const load = useCallback(async () => {
    const [libs, syms] = await Promise.all([fetchLibraries(), fetchAllSymbols()]);
    setLibraries(libs);
    setAllSymbols(syms);
    setSelectedLibId((prev) =>
      prev && libs.some((l) => l.id === prev) ? prev : libs[0]?.id ?? ''
    );
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedLibrary = useMemo(
    () => libraries.find((l) => l.id === selectedLibId) ?? null,
    [libraries, selectedLibId]
  );

  const symbolsInSelected = useMemo(
    () => allSymbols.filter((s) => s.libraryId === selectedLibId),
    [allSymbols, selectedLibId]
  );

  const dynamicCategories = useMemo(() => {
    const fromSyms = allSymbols.map((s) => s.category);
    return Array.from(new Set([...KNOWN_SYMBOL_CATEGORIES, ...fromSyms]));
  }, [allSymbols]);

  const categoriesInSelected = useMemo(() => {
    if (!selectedLibrary) return [];
    const set = new Set<string>();
    for (const s of symbolsInSelected) {
      if (s.category.trim()) set.add(s.category.trim());
    }
    for (const k of Object.keys(selectedLibrary.categoryMeta ?? {})) {
      if (k.trim()) set.add(k.trim());
    }
    const knownSet = new Set<string>(KNOWN_SYMBOL_CATEGORIES);
    const ordered: string[] = [];
    for (const known of KNOWN_SYMBOL_CATEGORIES) {
      if (set.has(known)) ordered.push(known);
    }
    const custom = Array.from(set)
      .filter((c) => !knownSet.has(c))
      .sort((a, b) => a.localeCompare(b, 'de'));
    return [...ordered, ...custom];
  }, [selectedLibrary, symbolsInSelected]);

  const uploadSubcategorySuggestions = useMemo(() => {
    const target = symCat.trim();
    const subs = allSymbols
      .filter((s) => (!target || s.category === target) && Boolean(s.subcategory?.trim()))
      .map((s) => s.subcategory!.trim());
    return Array.from(new Set(subs)).sort((a, b) => a.localeCompare(b, 'de'));
  }, [allSymbols, symCat]);

  const editSubcategorySuggestions = useMemo(() => {
    const target = editCat.trim();
    const subs = allSymbols
      .filter((s) => (!target || s.category === target) && Boolean(s.subcategory?.trim()))
      .map((s) => s.subcategory!.trim());
    return Array.from(new Set(subs)).sort((a, b) => a.localeCompare(b, 'de'));
  }, [allSymbols, editCat]);

  const knownConceptKeys = useMemo(() => {
    const keys = allSymbols
      .map((s) => s.conceptKey)
      .filter((k): k is string => Boolean(k));
    return Array.from(new Set(keys)).sort();
  }, [allSymbols]);

  const countsByLib = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of allSymbols) {
      map.set(s.libraryId, (map.get(s.libraryId) ?? 0) + 1);
    }
    return map;
  }, [allSymbols]);

  const handleCreateLibrary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLibName.trim() || busy) return;
    setBusy(true);
    setConflictRefs(null);
    try {
      const created = await createLibrary({
        name: newLibName.trim(),
        description: newLibDesc.trim(),
      });
      setNewLibName('');
      setNewLibDesc('');
      setSelectedLibId(created.id);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleMovePriority = async (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= libraries.length || busy) return;
    const nextOrder = [...libraries];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(targetIdx, 0, moved);

    setBusy(true);
    try {
      const updated = await reorderLibraries(nextOrder.map((l) => l.id));
      setLibraries(updated);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleLibrary = async (lib: SymbolLibrary) => {
    setBusy(true);
    setConflictRefs(null);
    try {
      await updateLibrary(lib.id, { enabled: !lib.enabled });
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteLibrary = async (lib: SymbolLibrary) => {
    setBusy(true);
    setConflictRefs(null);
    setStatusBanner(null);
    try {
      await deleteLibrary(lib.id);
      setPendingDeleteLibrary(null);
      await load();
    } catch (err) {
      setPendingDeleteLibrary(null);
      if (err instanceof ConflictError) {
        setConflictRefs(err.references);
      } else {
        setStatusBanner(err instanceof Error ? err.message : 'Error');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleImportZip = async (file: File | null) => {
    if (!file || busy) return;
    setBusy(true);
    setConflictRefs(null);
    setStatusBanner(null);
    try {
      const res = await importLibraryZip(file);
      setSelectedLibId(res.library.id);
      setStatusBanner(
        t('libraries.importSuccess', {
          name: res.library.name,
          count: res.symbolCount,
        })
      );
      await load();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadSymbol = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!symFile || !symLabel.trim() || !selectedLibId || busy) return;
    setBusy(true);
    setConflictRefs(null);
    try {
      const splitCsv = (raw: string) =>
        raw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

      await createCustomSymbol({
        file: symFile,
        libraryId: selectedLibId,
        label: symLabel.trim(),
        category: symCat.trim() || 'activities',
        subcategory: symSubcategory.trim() || undefined,
        conceptKey: symConceptKey.trim() || undefined,
        tags: splitCsv(symTags),
        synonyms: splitCsv(symSynonyms),
      });
      setSymLabel('');
      setSymSubcategory('');
      setSymConceptKey('');
      setSymTags('');
      setSymSynonyms('');
      setSymFile(null);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const openEditSymbol = (sym: SymbolItem) => {
    setEditingSym(sym);
    setEditLabel(sym.label);
    setEditCat(sym.category);
    setEditSubcategory(sym.subcategory ?? '');
    setEditConceptKey(sym.conceptKey ?? '');
    setEditTags(sym.tags.join(', '));
    setEditSynonyms(sym.synonyms.join(', '));
    setEditTranslations(
      Object.entries(sym.translations ?? {}).map(([lang, label]) => ({ lang, label }))
    );
    setConflictRefs(null);
  };

  const handleSaveSymbolEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSym || !editLabel.trim() || busy) return;
    setBusy(true);
    try {
      const splitCsv = (raw: string) =>
        raw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

      const nextTranslations: Record<string, string> = {};
      for (const row of editTranslations) {
        const k = row.lang.trim();
        const v = row.label.trim();
        if (k && v) nextTranslations[k] = v;
      }

      await updateSymbol(editingSym.id, {
        label: editLabel.trim(),
        category: editCat.trim() || 'activities',
        subcategory: editSubcategory.trim() || null,
        conceptKey: editConceptKey.trim() || null,
        tags: splitCsv(editTags),
        synonyms: splitCsv(editSynonyms),
        translations: nextTranslations,
        customProps: editingSym.customProps,
      });
      setEditingSym(null);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleReplaceSymbolImage = async (file: File | null) => {
    if (!editingSym || !file || busy) return;
    setBusy(true);
    try {
      const updated = await replaceSymbolImage(editingSym.id, file);
      setEditingSym(updated);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSymbol = async (sym: SymbolItem) => {
    setBusy(true);
    setConflictRefs(null);
    try {
      await deleteSymbol(sym.id);
      setPendingDeleteSymbol(null);
      setEditingSym(null);
      await load();
    } catch (err) {
      setPendingDeleteSymbol(null);
      if (err instanceof ConflictError) {
        setConflictRefs(err.references);
        setEditingSym(null);
      } else {
        setStatusBanner(err instanceof Error ? err.message : 'Error');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCategoryColorChange = async (
    libraryId: string,
    category: string,
    colorHex: string | null
  ) => {
    setBusy(true);
    try {
      const updated = await updateLibrary(libraryId, {
        categoryMeta: {
          [category]: { colorHex },
        },
      });
      setLibraries((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
    } finally {
      setBusy(false);
    }
  };

  const handleUploadCategoryImage = async (
    libraryId: string,
    category: string,
    file: File | null
  ) => {
    if (!file || busy) return;
    setBusy(true);
    try {
      const updated = await uploadLibraryCategoryImage(libraryId, category, file);
      setLibraries((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteCategoryImage = async () => {
    if (!pendingDeleteCategoryImage || busy) return;
    setBusy(true);
    try {
      const updated = await deleteLibraryCategoryImage(
        pendingDeleteCategoryImage.libraryId,
        pendingDeleteCategoryImage.category
      );
      setLibraries((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
      setPendingDeleteCategoryImage(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-magnet-dots flex h-dvh flex-col overflow-hidden">
      <AdminHeader
        backTo="/admin/system"
        backLabel={t('dashboard.backToAdminArea')}
        title={t('libraries.pageTitle')}
        subtitle={t('libraries.pageSubtitle')}
      />

      <datalist id="setup-category-datalist">
        {dynamicCategories.map((c) => (
          <option key={c} value={c}>
            {t(`symbolPicker.categories.${c}`, c)}
          </option>
        ))}
      </datalist>

      <datalist id="setup-upload-subcategory-datalist">
        {uploadSubcategorySuggestions.map((sub) => (
          <option key={sub} value={sub} />
        ))}
      </datalist>

      <datalist id="setup-edit-subcategory-datalist">
        {editSubcategorySuggestions.map((sub) => (
          <option key={sub} value={sub} />
        ))}
      </datalist>

      <datalist id="setup-concept-datalist">
        {knownConceptKeys.map((k) => (
          <option key={k} value={k} />
        ))}
      </datalist>

      <datalist id="setup-lang-datalist">
        {LANG_SUGGESTIONS.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>

      <div className="pe-scroll min-h-0 flex-1 overscroll-y-contain">
        <main className="mx-auto max-w-6xl space-y-7 px-5 py-7 sm:px-6 sm:py-8">
          {statusBanner && (
            <NoticeBanner
              tone="info"
              action={
                <button
                  type="button"
                  onClick={() => setStatusBanner(null)}
                  aria-label={t('common.cancel')}
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[9px] text-[var(--ink-secondary)] hover:bg-[var(--bg-card)]"
                >
                  <X className="h-4 w-4" />
                </button>
              }
            >
              {statusBanner}
            </NoticeBanner>
          )}

          {conflictRefs && (
            <NoticeBanner
              tone="danger"
              title={t('libraries.inUseError')}
              action={
                <button
                  type="button"
                  onClick={() => setConflictRefs(null)}
                  aria-label={t('common.cancel')}
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[9px] text-[var(--sem-danger-deep)] hover:bg-[#FFFFFF]/70"
                >
                  <X className="h-4 w-4" />
                </button>
              }
            >
              <ul className="mt-1.5 list-disc pl-5 text-[12.5px] font-semibold">
                {conflictRefs.map((ref, idx) => (
                  <li key={idx}>
                    {ref.kind}: {ref.label}
                  </li>
                ))}
              </ul>
            </NoticeBanner>
          )}

          {/* Top Bar: Create Library + Import .zip */}
          <section className="grid gap-5 lg:grid-cols-3">
            <Card variant="paper" className="lg:col-span-2">
              <CardHeader
                icon={<Images className="h-5 w-5" />}
                iconTone="petrol"
                title={t('libraries.newLibraryTitle')}
              />
              <CardContent className="pt-0">
                <form
                  onSubmit={(e) => void handleCreateLibrary(e)}
                  className="space-y-4"
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <TextInput
                      required
                      value={newLibName}
                      onChange={(e) => setNewLibName(e.target.value)}
                      placeholder={t('libraries.libraryNamePlaceholder')}
                    />
                    <TextInput
                      value={newLibDesc}
                      onChange={(e) => setNewLibDesc(e.target.value)}
                      placeholder={t('libraries.libraryDescPlaceholder')}
                    />
                  </div>
                  <div>
                    <Button
                      type="submit"
                      variant="primary"
                      iconLeft={<Plus className="h-4 w-4" />}
                      disabled={busy || !newLibName.trim()}
                    >
                      {t('libraries.createLibrary')}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            {/* .zip Import Card */}
            <label className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-[18px] border-2 border-dashed border-[#BFB29A] bg-[#FFFDF8]/80 p-6 text-center transition-colors hover:border-[var(--brand-petrol)] hover:bg-[var(--brand-petrol-soft)]/50">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-[12px] border-[1.5px] border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)] text-[var(--brand-petrol)]">
                <Archive className="h-6 w-6" />
              </span>
              <div className="font-display text-[18px] font-semibold text-[var(--ink-primary)]">
                {busy ? t('libraries.importing') : t('libraries.importZip')}
              </div>
              <span className="font-mono text-[12px] font-semibold text-[var(--ink-muted)]">
                .plan-e-lib.zip / .zip
              </span>
              <input
                type="file"
                accept=".zip,application/zip"
                className="hidden"
                onChange={(e) => {
                  void handleImportZip(e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
            </label>
          </section>

          {/* Priority-Ordered Libraries Grid */}
          <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {libraries.map((lib, idx) => {
              const isSelected = lib.id === selectedLibId;
              const count = countsByLib.get(lib.id) ?? 0;
              return (
                <Card
                  key={lib.id}
                  variant="paper"
                  padding="md"
                  onClick={() => setSelectedLibId(lib.id)}
                  className={`cursor-pointer transition-all ${
                    isSelected
                      ? 'border-2 border-[var(--brand-petrol)] shadow-[0_3px_0_#9EC7D0,0_10px_24px_-14px_rgba(33,103,120,0.22)]'
                      : 'hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono tabular-nums rounded-[8px] border border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--brand-petrol-deep)]">
                          {t('libraries.priorityRank', { rank: idx + 1 })}
                        </span>
                        {lib.isBuiltin && (
                          <span className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-well)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--ink-secondary)] uppercase">
                            {t('libraries.builtinBadge')}
                          </span>
                        )}
                      </div>
                      <h3 className="font-display mt-1.5 text-[19px] font-semibold leading-snug text-[var(--ink-primary)]">
                        {lib.name}
                      </h3>
                      {lib.description && (
                        <p className="mt-0.5 text-[13px] font-medium text-[var(--ink-secondary)]">
                          {lib.description}
                        </p>
                      )}
                      <div className="font-mono tabular-nums mt-2 text-[12.5px] font-semibold text-[var(--brand-petrol)]">
                        {t('libraries.symbolCount', { count })}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleToggleLibrary(lib);
                      }}
                      className={`inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-[10px] border-[1.5px] px-2.5 py-1 text-[12px] font-bold transition-colors ${
                        lib.enabled
                          ? 'border-[var(--sem-success-border)] bg-[var(--sem-success-soft)] text-[var(--sem-success-deep)]'
                          : 'border-[var(--border-default)] bg-[var(--bg-well)] text-[var(--ink-secondary)]'
                      }`}
                    >
                      <Power className="h-3.5 w-3.5" />
                      <span>
                        {lib.enabled ? t('libraries.enabled') : t('libraries.disabled')}
                      </span>
                    </button>
                  </div>

                  <div
                    className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <a
                        href={getLibraryExportUrl(lib.id)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border-[1.5px] border-[#CFC2AB] bg-[var(--bg-card)] px-3 py-1.5 text-[13px] font-bold text-[var(--ink-primary)] shadow-[0_2px_0_#CFC2AB] transition-colors hover:bg-[var(--bg-card-sub)]"
                      >
                        <Download className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />
                        <span>{t('libraries.exportZip')}</span>
                      </a>

                      {!lib.isBuiltin && (
                        <Button
                          variant="danger-soft"
                          size="sm"
                          iconLeft={<Trash2 className="h-3.5 w-3.5" />}
                          onClick={() => setPendingDeleteLibrary(lib)}
                        >
                          {t('common.delete')}
                        </Button>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0 || busy}
                        onClick={() => void handleMovePriority(idx, -1)}
                        title={t('libraries.moveUp')}
                        aria-label={t('libraries.moveUp')}
                        className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-[10px] border-[1.5px] border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--ink-secondary)] shadow-[0_1.5px_0_#D4C8B3] transition-colors hover:bg-[var(--bg-card-sub)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === libraries.length - 1 || busy}
                        onClick={() => void handleMovePriority(idx, 1)}
                        title={t('libraries.moveDown')}
                        aria-label={t('libraries.moveDown')}
                        className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-[10px] border-[1.5px] border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--ink-secondary)] shadow-[0_1.5px_0_#D4C8B3] transition-colors hover:bg-[var(--bg-card-sub)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </section>

          {/* Selected Library Workspace */}
          {selectedLibrary && (
            <Card variant="paper" padding="md" className="space-y-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border-hairline)] pb-4">
                <h2 className="font-display text-[24px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
                  {selectedLibrary.name}
                </h2>
                <span className="font-mono tabular-nums text-[13.5px] font-semibold text-[var(--ink-secondary)]">
                  {t('libraries.symbolCount', { count: symbolsInSelected.length })}
                </span>
              </div>

              {/* Add Symbol to Library */}
              {!selectedLibrary.isBuiltin && (
                <Card variant="dashed" padding="md">
                  <form
                    onSubmit={(e) => void handleUploadSymbol(e)}
                    className="space-y-4"
                  >
                    <div className="text-[13.5px] font-extrabold text-[var(--ink-primary)]">
                      {t('libraries.addSymbolTitle')}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <TextInput
                        required
                        value={symLabel}
                        onChange={(e) => setSymLabel(e.target.value)}
                        placeholder={t('libraries.symbolLabel')}
                      />
                      <TextInput
                        required
                        list="setup-category-datalist"
                        value={symCat}
                        onChange={(e) => setSymCat(e.target.value)}
                        placeholder={t('libraries.symbolCategory')}
                      />
                      <TextInput
                        list="setup-upload-subcategory-datalist"
                        value={symSubcategory}
                        onChange={(e) => setSymSubcategory(e.target.value)}
                        aria-label={t('libraries.symbolSubcategory')}
                        placeholder={t('libraries.symbolSubcategoryPlaceholder')}
                      />
                      <label className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[11px] border-2 border-dashed border-[#BFB29A] bg-[#FFFFFF] px-3.5 py-2 text-[13px] font-bold text-[var(--brand-petrol-deep)] transition-colors hover:border-[var(--brand-petrol)] hover:bg-[var(--brand-petrol-soft)]/50">
                        <Upload className="h-4 w-4 shrink-0" />
                        <span className="truncate">
                          {symFile ? symFile.name : t('symbolPicker.uploadImageLabel')}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          required
                          className="hidden"
                          onChange={(e) => setSymFile(e.target.files?.[0] ?? null)}
                        />
                      </label>
                      <TextInput
                        list="setup-concept-datalist"
                        value={symConceptKey}
                        onChange={(e) => setSymConceptKey(e.target.value)}
                        placeholder={t('libraries.symbolConceptKey')}
                      />
                      <TextInput
                        value={symTags}
                        onChange={(e) => setSymTags(e.target.value)}
                        placeholder={t('libraries.symbolTags')}
                      />
                      <TextInput
                        value={symSynonyms}
                        onChange={(e) => setSymSynonyms(e.target.value)}
                        placeholder={t('libraries.symbolSynonyms')}
                      />
                    </div>
                    <Button
                      type="submit"
                      variant="primary"
                      iconLeft={<Plus className="h-4 w-4" />}
                      disabled={busy || !symFile || !symLabel.trim()}
                    >
                      {t('libraries.uploadSymbolBtn')}
                    </Button>
                  </form>
                </Card>
              )}

              {/* Collapsible Category Color & Image Appearance Editor */}
              {categoriesInSelected.length > 0 && (
                <Card variant="well" padding="none" className="overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setCategoryEditorOpen((prev) => !prev)}
                    className="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[#E2D8C6]/60"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Palette className="h-4.5 w-4.5 shrink-0 text-[var(--brand-petrol)]" />
                      <div className="min-w-0">
                        <div className="text-[14px] font-bold text-[var(--ink-primary)]">
                          {t('libraries.categorySettingsTitle')}
                        </div>
                        <p className="text-[12.5px] font-medium text-[var(--ink-secondary)]">
                          {t('libraries.categorySettingsHint')}
                        </p>
                      </div>
                    </div>
                    {categoryEditorOpen ? (
                      <ChevronUp className="h-5 w-5 shrink-0 text-[var(--ink-secondary)]" />
                    ) : (
                      <ChevronDown className="h-5 w-5 shrink-0 text-[var(--ink-secondary)]" />
                    )}
                  </button>

                  {categoryEditorOpen && (
                    <div className="grid gap-3 border-t border-[#D7CCB7] p-4 sm:grid-cols-2 lg:grid-cols-3">
                      {categoriesInSelected.map((cat) => {
                        const catSymbols = symbolsInSelected.filter(
                          (s) => s.category === cat
                        );
                        const appearance = resolveCategoryAppearance(
                          cat,
                          [selectedLibrary],
                          catSymbols
                        );
                        const catLabel = t(`symbolPicker.categories.${cat}`, cat);
                        const activeColor =
                          appearance.customColorHex ?? appearance.theme.pillBorder;

                        return (
                          <div
                            key={cat}
                            className="flex flex-col justify-between gap-3 rounded-[14px] border-[1.5px] bg-[var(--bg-card)] p-3.5 shadow-[0_2px_0_#D4C8B3]"
                            style={{
                              borderColor: appearance.theme.zoneBorder,
                            }}
                          >
                            <div className="flex items-center gap-3">
                              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] p-1">
                                {appearance.imageUrl ? (
                                  <img
                                    src={appearance.imageUrl}
                                    alt={catLabel}
                                    className="h-full w-full object-contain"
                                  />
                                ) : (
                                  <Images className="h-5 w-5 text-[var(--ink-muted)]" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                                    style={{ backgroundColor: activeColor }}
                                  />
                                  <div className="truncate text-[14px] font-bold text-[var(--ink-primary)]">
                                    {catLabel}
                                  </div>
                                </div>
                                <div className="font-mono tabular-nums text-[12px] font-semibold text-[var(--ink-muted)]">
                                  {t('libraries.symbolCount', {
                                    count: catSymbols.length,
                                  })}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-[10px] border-[1.5px] border-[var(--border-default)] bg-[#FFFFFF] px-2.5 py-1 text-[12px] font-bold text-[var(--ink-primary)] hover:border-[var(--border-strong)]">
                                <input
                                  type="color"
                                  value={activeColor}
                                  disabled={busy}
                                  aria-label={t('libraries.categoryColorAria', {
                                    category: catLabel,
                                  })}
                                  onChange={(e) =>
                                    void handleCategoryColorChange(
                                      selectedLibrary.id,
                                      cat,
                                      e.target.value
                                    )
                                  }
                                  className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                                />
                                <span>{t('libraries.categoryColorLabel')}</span>
                              </label>

                              {appearance.customColorHex && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleCategoryColorChange(
                                      selectedLibrary.id,
                                      cat,
                                      null
                                    )
                                  }
                                  title={t('libraries.categoryColorReset')}
                                  aria-label={t('libraries.categoryColorReset')}
                                  className="inline-flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center rounded-[10px] border-[1.5px] border-[var(--border-default)] bg-[#FFFFFF] text-[var(--ink-secondary)] hover:bg-[var(--bg-card-sub)]"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                </button>
                              )}

                              <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-[10px] border-[1.5px] border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)] px-2.5 py-1 text-[12px] font-bold text-[var(--brand-petrol-deep)] hover:bg-[#D6EAEF]">
                                <Upload className="h-3.5 w-3.5" />
                                <span>{t('libraries.categoryImageChoose')}</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    void handleUploadCategoryImage(
                                      selectedLibrary.id,
                                      cat,
                                      e.target.files?.[0] ?? null
                                    );
                                    e.target.value = '';
                                  }}
                                />
                              </label>

                              {appearance.customImageUrl && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    setPendingDeleteCategoryImage({
                                      libraryId: selectedLibrary.id,
                                      category: cat,
                                    })
                                  }
                                  title={t('libraries.categoryImageRemove')}
                                  aria-label={t('libraries.categoryImageRemove')}
                                  className="inline-flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center rounded-[10px] border-[1.5px] border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] text-[var(--sem-danger-deep)] hover:bg-[#FADDDD]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>
              )}

              {/* 6-Column Laminated SymbolTile Browser */}
              {symbolsInSelected.length === 0 ? (
                <div className="py-10 text-center text-[15px] font-semibold text-[var(--ink-muted)]">
                  {t('libraries.emptyLibrary')}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                  {symbolsInSelected.map((sym) => {
                    const theme = resolveCategoryAppearance(
                      sym.category,
                      [selectedLibrary],
                      [sym]
                    ).theme;
                    const catLabel = t(`symbolPicker.categories.${sym.category}`, sym.category);
                    const subLabel = sym.subcategory?.trim();
                    return (
                      <button
                        key={sym.id}
                        type="button"
                        onClick={() => openEditSymbol(sym)}
                        title={subLabel ? `${catLabel} › ${subLabel}` : catLabel}
                        className="group flex aspect-square cursor-pointer flex-col items-center justify-between gap-1.5 rounded-[12px] border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] p-2.5 text-center shadow-[0_2px_0_#D4C8B3] transition-all hover:-translate-y-[1px] hover:border-[var(--brand-petrol)] active:translate-y-[1px]"
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: theme.pillBorder }}
                            aria-hidden="true"
                          />
                          <span className="truncate text-[10px] font-bold text-[var(--ink-muted)]">
                            {subLabel ? `${catLabel} › ${subLabel}` : catLabel}
                          </span>
                        </div>

                        <div className="flex min-h-0 flex-1 items-center justify-center p-1">
                          <img
                            src={sym.imageUrl}
                            alt={sym.label}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>

                        <div className="w-full">
                          <div className="line-clamp-2 text-[12.5px] font-bold leading-tight text-[var(--ink-primary)]">
                            {sym.label}
                          </div>
                          {sym.conceptKey && (
                            <div className="font-mono mt-0.5 truncate text-[9.5px] font-semibold text-[var(--ink-muted)]">
                              {sym.conceptKey}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>
          )}
        </main>
      </div>

      {/* Edit Symbol Modal */}
      <ModalShell
        open={editingSym !== null}
        onClose={() => {
          if (!busy) setEditingSym(null);
        }}
        size="lg"
        title={t('libraries.editSymbolTitle')}
        subtitle={editingSym?.label}
        headerIcon={<Images className="h-5 w-5" />}
        headerIconTone="petrol"
        closeLabel={t('common.cancel')}
        footer={
          <>
            {editingSym && !editingSym.imageUrl.startsWith('/media/builtin/') ? (
              <Button
                variant="danger-soft"
                iconLeft={<Trash2 className="h-4 w-4" />}
                disabled={busy}
                onClick={() => setPendingDeleteSymbol(editingSym)}
              >
                {t('common.delete')}
              </Button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2.5">
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => setEditingSym(null)}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                form="edit-symbol-form"
                variant="primary"
                iconLeft={<Check className="h-4 w-4" />}
                loading={busy}
              >
                {t('common.save')}
              </Button>
            </div>
          </>
        }
      >
        {editingSym && (
          <form
            id="edit-symbol-form"
            onSubmit={(e) => void handleSaveSymbolEdit(e)}
            className="space-y-5 p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex aspect-square h-24 w-24 shrink-0 items-center justify-center rounded-[12px] border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] p-2 shadow-[0_2px_0_#D4C8B3]">
                <img
                  src={editingSym.imageUrl}
                  alt={editingSym.label}
                  className="h-full w-full object-contain"
                />
              </div>
              {!editingSym.imageUrl.startsWith('/media/builtin/') && (
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[12px] border-[1.5px] border-[#CFC2AB] bg-[var(--bg-card)] px-4 py-2 text-[14px] font-bold text-[var(--ink-primary)] shadow-[var(--shadow-btn-secondary)] transition-colors hover:bg-[var(--bg-card-sub)]">
                  <Upload className="h-4 w-4 text-[var(--ink-secondary)]" />
                  <span>{t('libraries.replaceImage')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) =>
                      void handleReplaceSymbolImage(e.target.files?.[0] ?? null)
                    }
                  />
                </label>
              )}
            </div>

            <div className="space-y-4">
              <FormField label={t('libraries.symbolLabel')} required>
                <TextInput
                  required
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                  placeholder={t('libraries.symbolLabel')}
                />
              </FormField>

              <div className="grid gap-3 sm:grid-cols-3">
                <FormField label={t('libraries.symbolCategory')} required>
                  <TextInput
                    required
                    list="setup-category-datalist"
                    value={editCat}
                    onChange={(e) => setEditCat(e.target.value)}
                    placeholder={t('libraries.symbolCategory')}
                  />
                </FormField>
                <FormField label={t('libraries.symbolSubcategory')}>
                  <TextInput
                    list="setup-edit-subcategory-datalist"
                    value={editSubcategory}
                    onChange={(e) => setEditSubcategory(e.target.value)}
                    aria-label={t('libraries.symbolSubcategory')}
                    placeholder={t('libraries.symbolSubcategoryPlaceholder')}
                  />
                </FormField>
                <FormField label={t('libraries.symbolConceptKey')}>
                  <TextInput
                    list="setup-concept-datalist"
                    value={editConceptKey}
                    onChange={(e) => setEditConceptKey(e.target.value)}
                    placeholder={t('libraries.symbolConceptKey')}
                    className="font-mono"
                  />
                </FormField>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label={t('libraries.symbolTags')}>
                  <TextInput
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    placeholder={t('libraries.symbolTags')}
                  />
                </FormField>
                <FormField label={t('libraries.symbolSynonyms')}>
                  <TextInput
                    value={editSynonyms}
                    onChange={(e) => setEditSynonyms(e.target.value)}
                    placeholder={t('libraries.symbolSynonyms')}
                  />
                </FormField>
              </div>

              {/* Dynamic Multi-Language Translations Editor */}
              <Card variant="well" padding="sm" className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-extrabold tracking-[0.06em] text-[var(--ink-secondary)] uppercase">
                    {t('libraries.translationsTitle')}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    iconLeft={<Plus className="h-3.5 w-3.5" />}
                    onClick={() =>
                      setEditTranslations((prev) => [...prev, { lang: '', label: '' }])
                    }
                  >
                    {t('libraries.addTranslation')}
                  </Button>
                </div>

                {editTranslations.map((row, rIdx) => (
                  <div key={rIdx} className="flex items-center gap-2">
                    <TextInput
                      list="setup-lang-datalist"
                      value={row.lang}
                      onChange={(e) =>
                        setEditTranslations((prev) =>
                          prev.map((item, i) =>
                            i === rIdx ? { ...item, lang: e.target.value } : item
                          )
                        )
                      }
                      placeholder={t('libraries.langCodePlaceholder')}
                      className="font-mono w-28 shrink-0"
                    />
                    <TextInput
                      value={row.label}
                      onChange={(e) =>
                        setEditTranslations((prev) =>
                          prev.map((item, i) =>
                            i === rIdx ? { ...item, label: e.target.value } : item
                          )
                        )
                      }
                      placeholder={t('libraries.translatedLabelPlaceholder')}
                      className="min-w-0 flex-1"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEditTranslations((prev) => prev.filter((_, i) => i !== rIdx))
                      }
                      aria-label={t('common.delete')}
                      className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] text-[var(--sem-danger-deep)] transition-colors hover:bg-[var(--sem-danger)] hover:text-[#FFFDF8]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </Card>

              {/* Read-Only customProps from manifest.json */}
              {Object.keys(editingSym.customProps ?? {}).length > 0 && (
                <Card variant="well" padding="sm" className="space-y-1.5">
                  <div className="text-[11.5px] font-bold text-[var(--ink-secondary)]">
                    {t('libraries.customPropsReadonly')}
                  </div>
                  <pre className="font-mono overflow-x-auto text-[11.5px] text-[var(--ink-primary)]">
                    {JSON.stringify(editingSym.customProps, null, 2)}
                  </pre>
                </Card>
              )}
            </div>
          </form>
        )}
      </ModalShell>

      {/* Confirm Delete Library */}
      <ConfirmDialog
        open={pendingDeleteLibrary !== null}
        title={t('common.delete')}
        message={
          pendingDeleteLibrary
            ? `Soll die Symbolbibliothek „${pendingDeleteLibrary.name}“ wirklich gelöscht werden?`
            : ''
        }
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        loading={busy}
        onCancel={() => {
          if (!busy) setPendingDeleteLibrary(null);
        }}
        onConfirm={() => {
          if (pendingDeleteLibrary) {
            void handleDeleteLibrary(pendingDeleteLibrary);
          }
        }}
      />

      {/* Confirm Delete Symbol */}
      <ConfirmDialog
        open={pendingDeleteSymbol !== null}
        title={t('common.delete')}
        message={
          pendingDeleteSymbol
            ? `Soll das Symbol „${pendingDeleteSymbol.label}“ wirklich gelöscht werden?`
            : ''
        }
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        loading={busy}
        onCancel={() => {
          if (!busy) setPendingDeleteSymbol(null);
        }}
        onConfirm={() => {
          if (pendingDeleteSymbol) {
            void handleDeleteSymbol(pendingDeleteSymbol);
          }
        }}
      />

      {/* Confirm Category Image Removal */}
      <ConfirmDialog
        open={pendingDeleteCategoryImage !== null}
        title={t('libraries.categoryImageRemoveConfirmTitle')}
        message={
          pendingDeleteCategoryImage
            ? t('libraries.categoryImageRemoveConfirmBody', {
                category: t(
                  `symbolPicker.categories.${pendingDeleteCategoryImage.category}`,
                  pendingDeleteCategoryImage.category
                ),
              })
            : ''
        }
        confirmLabel={t('libraries.categoryImageRemove')}
        cancelLabel={t('common.cancel')}
        loading={busy}
        onCancel={() => {
          if (!busy) setPendingDeleteCategoryImage(null);
        }}
        onConfirm={() => void handleConfirmDeleteCategoryImage()}
      />
    </div>
  );
}
