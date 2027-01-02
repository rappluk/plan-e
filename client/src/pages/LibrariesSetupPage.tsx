import {
  formatCategoryPath,
  getSymbolCategoryPaths,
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
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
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
  fetchLibraries,
  getLibraryExportUrl,
  importLibraryZip,
  reorderLibraries,
  replaceSymbolImage,
  searchSymbols,
  updateLibrary,
  updateSymbol,
  uploadLibraryCategoryImage,
} from '../lib/api';

const LANG_SUGGESTIONS = ['en', 'tr', 'uk', 'ar', 'pl', 'fr', 'de-simple'];
const ADMIN_PAGE_SIZE = 60;

interface TranslationRow {
  lang: string;
  label: string;
}

export function LibrariesSetupPage() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en-US' : 'de-DE';
  const formatCount = useCallback(
    (count: number) => count.toLocaleString(locale),
    [locale]
  );
  const fieldIdPrefix = useId();
  const newLibNameId = `${fieldIdPrefix}-new-lib-name`;
  const newLibDescId = `${fieldIdPrefix}-new-lib-desc`;
  const symLabelId = `${fieldIdPrefix}-sym-label`;
  const symCatId = `${fieldIdPrefix}-sym-cat`;
  const symSubcatId = `${fieldIdPrefix}-sym-subcat`;
  const symFileId = `${fieldIdPrefix}-sym-file`;
  const symTagsId = `${fieldIdPrefix}-sym-tags`;
  const symSynonymsId = `${fieldIdPrefix}-sym-synonyms`;
  const editLabelId = `${fieldIdPrefix}-edit-label`;
  const editCatId = `${fieldIdPrefix}-edit-cat`;
  const editSubcatId = `${fieldIdPrefix}-edit-subcat`;
  const editPathsId = `${fieldIdPrefix}-edit-paths`;
  const editTagsId = `${fieldIdPrefix}-edit-tags`;
  const editSynonymsId = `${fieldIdPrefix}-edit-synonyms`;
  const browserSearchId = `${fieldIdPrefix}-browser-search`;
  const browserCategoryId = `${fieldIdPrefix}-browser-category`;
  const [libraries, setLibraries] = useState<SymbolLibrary[]>([]);
  const [countsByLib, setCountsByLib] = useState<Record<string, number>>({});
  const [pagedSymbols, setPagedSymbols] = useState<SymbolItem[]>([]);
  const [totalFiltered, setTotalFiltered] = useState(0);
  const [loadingSymbols, setLoadingSymbols] = useState(false);
  const [selectedLibId, setSelectedLibId] = useState<string>('');
  const searchReqIdRef = useRef(0);

  // Create library form
  const [newLibName, setNewLibName] = useState('');
  const [newLibDesc, setNewLibDesc] = useState('');

  // Upload symbol form
  const [symLabel, setSymLabel] = useState('');
  const [symCat, setSymCat] = useState('activities');
  const [symSubcategory, setSymSubcategory] = useState('');
  const [symTags, setSymTags] = useState('');
  const [symSynonyms, setSymSynonyms] = useState('');
  const [symFile, setSymFile] = useState<File | null>(null);

  // Collapsible category appearance editor
  const [categoryEditorOpen, setCategoryEditorOpen] = useState(false);

  // Admin browser filter & pagination (keeps 10,000+ symbol libraries responsive)
  const [browserSearch, setBrowserSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [browserCategory, setBrowserCategory] = useState('');
  const [browserPage, setBrowserPage] = useState(0);

  // Edit symbol modal
  const [editingSym, setEditingSym] = useState<SymbolItem | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editCat, setEditCat] = useState('activities');
  const [editSubcategory, setEditSubcategory] = useState('');
  const [editCategoryPathsText, setEditCategoryPathsText] = useState('');
  const [editTags, setEditTags] = useState('');
  const [editSynonyms, setEditSynonyms] = useState('');
  const [editTranslations, setEditTranslations] = useState<TranslationRow[]>([]);

  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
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

  const loadLibrariesAndCounts = useCallback(async (): Promise<SymbolLibrary[]> => {
    const libs = await fetchLibraries();
    const countEntries = await Promise.all(
      libs.map(async (lib) => {
        if (lib.categories !== undefined) {
          const total = lib.categories.reduce((sum, c) => sum + c.count, 0);
          return [lib.id, total] as const;
        }
        const res = await searchSymbols({
          libraryId: lib.id,
          limit: 1,
          offset: 0,
          includeDisabled: true,
        });
        return [lib.id, res.total] as const;
      })
    );
    setLibraries(libs);
    setCountsByLib(Object.fromEntries(countEntries));
    setSelectedLibId((prev) =>
      prev && libs.some((l) => l.id === prev) ? prev : libs[0]?.id ?? ''
    );
    return libs;
  }, []);

  const loadSymbolsPage = useCallback(
    async (opts?: { libId?: string; q?: string; category?: string; page?: number }) => {
      const libId = opts?.libId ?? selectedLibId;
      if (!libId) {
        setPagedSymbols([]);
        setTotalFiltered(0);
        return;
      }
      const q = opts?.q ?? debouncedSearch;
      const category = opts?.category ?? browserCategory;
      const page = opts?.page ?? browserPage;
      const reqId = ++searchReqIdRef.current;
      setLoadingSymbols(true);
      try {
        const res = await searchSymbols({
          libraryId: libId,
          q: q.trim() || undefined,
          category: category || undefined,
          limit: ADMIN_PAGE_SIZE,
          offset: page * ADMIN_PAGE_SIZE,
          includeDisabled: true,
          lang: i18n.language,
        });
        if (searchReqIdRef.current !== reqId) return;
        setPagedSymbols(res.items);
        setTotalFiltered(res.total);
        setLoadError(null);
      } catch (err) {
        if (searchReqIdRef.current !== reqId) return;
        setLoadError(err instanceof Error ? err.message : String(err));
      } finally {
        if (searchReqIdRef.current === reqId) {
          setLoadingSymbols(false);
        }
      }
    },
    [selectedLibId, debouncedSearch, browserCategory, browserPage, i18n.language]
  );

  const load = useCallback(async () => {
    try {
      await loadLibrariesAndCounts();
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, [loadLibrariesAndCounts]);

  const refreshAll = useCallback(async () => {
    const libs = await loadLibrariesAndCounts();
    const targetLibId =
      selectedLibId && libs.some((l) => l.id === selectedLibId)
        ? selectedLibId
        : libs[0]?.id ?? '';
    await loadSymbolsPage({ libId: targetLibId });
  }, [loadLibrariesAndCounts, loadSymbolsPage, selectedLibId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(browserSearch);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [browserSearch]);

  useEffect(() => {
    setBrowserPage(0);
  }, [selectedLibId, debouncedSearch, browserCategory]);

  useEffect(() => {
    if (!selectedLibId) {
      setPagedSymbols([]);
      setTotalFiltered(0);
      return;
    }
    void loadSymbolsPage({ libId: selectedLibId });
  }, [selectedLibId, debouncedSearch, browserCategory, browserPage, loadSymbolsPage]);

  const selectedLibrary = useMemo(
    () => libraries.find((l) => l.id === selectedLibId) ?? null,
    [libraries, selectedLibId]
  );

  const selectedLibTotal = selectedLibId ? countsByLib[selectedLibId] ?? 0 : 0;

  const totalBrowserPages = Math.max(1, Math.ceil(totalFiltered / ADMIN_PAGE_SIZE));
  const clampedBrowserPage = Math.min(browserPage, totalBrowserPages - 1);

  useEffect(() => {
    if (browserPage !== clampedBrowserPage) {
      setBrowserPage(clampedBrowserPage);
    }
  }, [browserPage, clampedBrowserPage]);

  const dynamicCategories = useMemo(() => {
    const libCats = libraries.flatMap((l) => (l.categories ?? []).map((c) => c.name));
    const metaCats = libraries.flatMap((l) => Object.keys(l.categoryMeta ?? {}));
    return Array.from(new Set([...KNOWN_SYMBOL_CATEGORIES, ...metaCats, ...libCats]));
  }, [libraries]);

  const categoryMetaInSelected = useMemo(() => {
    const map = new Map<
      string,
      { count: number; representativeImageUrl: string | null }
    >();
    for (const c of selectedLibrary?.categories ?? []) {
      const name = c.name.trim();
      if (name) {
        map.set(name, {
          count: c.count,
          representativeImageUrl: c.representativeImageUrl ?? null,
        });
      }
    }
    return map;
  }, [selectedLibrary]);

  const categoriesInSelected = useMemo(() => {
    if (!selectedLibrary) return [];
    const set = new Set<string>();
    for (const c of selectedLibrary.categories ?? []) {
      if (c.name.trim()) set.add(c.name.trim());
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
  }, [selectedLibrary]);

  useEffect(() => {
    if (!selectedLibrary) return;
    const defaultCat = categoriesInSelected[0] ?? 'activities';
    setSymCat((prev) => {
      if (!prev || prev === 'activities') return defaultCat;
      return prev;
    });
  }, [selectedLibrary?.id, categoriesInSelected]);

  const uploadSubcategorySuggestions = useMemo(() => {
    const target = symCat.trim();
    const subs = pagedSymbols
      .filter((s) => (!target || s.category === target) && Boolean(s.subcategory?.trim()))
      .map((s) => s.subcategory!.trim());
    return Array.from(new Set(subs)).sort((a, b) => a.localeCompare(b, 'de'));
  }, [pagedSymbols, symCat]);

  const editSubcategorySuggestions = useMemo(() => {
    const target = editCat.trim();
    const subs = pagedSymbols
      .filter((s) => (!target || s.category === target) && Boolean(s.subcategory?.trim()))
      .map((s) => s.subcategory!.trim());
    return Array.from(new Set(subs)).sort((a, b) => a.localeCompare(b, 'de'));
  }, [pagedSymbols, editCat]);

  const handleCreateLibrary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLibName.trim() || busy) return;
    setBusy(true);
    setConflictRefs(null);
    setErrorMsg(null);
    try {
      const created = await createLibrary({
        name: newLibName.trim(),
        description: newLibDesc.trim(),
      });
      setNewLibName('');
      setNewLibDesc('');
      setSelectedLibId(created.id);
      await loadLibrariesAndCounts();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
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
    setErrorMsg(null);
    try {
      const updated = await reorderLibraries(nextOrder.map((l) => l.id));
      setLibraries(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleLibrary = async (lib: SymbolLibrary) => {
    setBusy(true);
    setConflictRefs(null);
    setErrorMsg(null);
    try {
      await updateLibrary(lib.id, { enabled: !lib.enabled });
      await loadLibrariesAndCounts();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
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
      await refreshAll();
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
      await loadLibrariesAndCounts();
      await loadSymbolsPage({ libId: res.library.id, page: 0 });
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadSymbol = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!symLabel.trim() || !selectedLibId || busy) return;
    if (!symFile) {
      setErrorMsg(t('symbolPicker.uploadImageLabel'));
      return;
    }
    setBusy(true);
    setConflictRefs(null);
    setErrorMsg(null);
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
        tags: splitCsv(symTags),
        synonyms: splitCsv(symSynonyms),
      });
      setSymLabel('');
      setSymSubcategory('');
      setSymTags('');
      setSymSynonyms('');
      setSymFile(null);
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const openEditSymbol = (sym: SymbolItem) => {
    setEditingSym(sym);
    setEditLabel(sym.label);
    setEditCat(sym.category);
    setEditSubcategory(sym.subcategory ?? '');
    setEditCategoryPathsText(
      getSymbolCategoryPaths(sym)
        .map((p) => p.join(' > '))
        .join('\n')
    );
    setEditTags(sym.tags.join(', '));
    setEditSynonyms(sym.synonyms.join(', '));
    setEditTranslations(
      Object.entries(sym.translations ?? {}).map(([lang, label]) => ({ lang, label }))
    );
    setEditError(null);
    setConflictRefs(null);
  };

  const handleSaveSymbolEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSym || !editLabel.trim() || busy) return;
    setBusy(true);
    setEditError(null);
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

      const parsedPaths = editCategoryPathsText
        .split('\n')
        .map((line) =>
          line
            .split(/[|>›]+/)
            .map((seg) => seg.trim())
            .filter(Boolean)
        )
        .filter((p) => p.length > 0);
      const fallbackPath = [
        editCat.trim() || 'activities',
        ...(editSubcategory.trim() ? [editSubcategory.trim()] : []),
      ];
      const nextCategoryPaths = parsedPaths.length > 0 ? parsedPaths : [fallbackPath];

      await updateSymbol(editingSym.id, {
        label: editLabel.trim(),
        category: nextCategoryPaths[0][0],
        subcategory: nextCategoryPaths[0][1] ?? null,
        categoryPaths: nextCategoryPaths,
        tags: splitCsv(editTags),
        synonyms: splitCsv(editSynonyms),
        translations: nextTranslations,
        customProps: editingSym.customProps,
      });
      setEditingSym(null);
      await refreshAll();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReplaceSymbolImage = async (file: File | null) => {
    if (!editingSym || !file || busy) return;
    setBusy(true);
    setEditError(null);
    try {
      const updated = await replaceSymbolImage(editingSym.id, file);
      setEditingSym(updated);
      await loadSymbolsPage();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : String(err));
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
      await refreshAll();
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
    setErrorMsg(null);
    try {
      const updated = await updateLibrary(libraryId, {
        categoryMeta: {
          [category]: { colorHex },
        },
      });
      setLibraries((prev) =>
        prev.map((l) =>
          l.id === updated.id ? { ...updated, categories: l.categories } : l
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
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
    setErrorMsg(null);
    try {
      const updated = await uploadLibraryCategoryImage(libraryId, category, file);
      setLibraries((prev) =>
        prev.map((l) =>
          l.id === updated.id ? { ...updated, categories: l.categories } : l
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteCategoryImage = async () => {
    if (!pendingDeleteCategoryImage || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const updated = await deleteLibraryCategoryImage(
        pendingDeleteCategoryImage.libraryId,
        pendingDeleteCategoryImage.category
      );
      setLibraries((prev) =>
        prev.map((l) =>
          l.id === updated.id ? { ...updated, categories: l.categories } : l
        )
      );
      setPendingDeleteCategoryImage(null);
    } catch (err) {
      setPendingDeleteCategoryImage(null);
      setErrorMsg(err instanceof Error ? err.message : String(err));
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

      <datalist id="setup-lang-datalist">
        {LANG_SUGGESTIONS.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>

      <div className="pe-scroll min-h-0 flex-1 overscroll-y-contain">
        <main className="mx-auto max-w-6xl space-y-7 px-5 py-7 sm:px-6 sm:py-8">
          {loadError && (
            <NoticeBanner
              tone="danger"
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void load()}
                  className="min-h-[44px]"
                >
                  Erneut versuchen
                </Button>
              }
            >
              {loadError}
            </NoticeBanner>
          )}

          {errorMsg && (
            <NoticeBanner
              tone="danger"
              action={
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  aria-label={t('common.cancel')}
                  className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[9px] text-[var(--sem-danger-deep)] hover:bg-[#FFFFFF]/70"
                >
                  <X className="h-4 w-4" />
                </button>
              }
            >
              {errorMsg}
            </NoticeBanner>
          )}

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
                      id={newLibNameId}
                      required
                      value={newLibName}
                      onChange={(e) => setNewLibName(e.target.value)}
                      placeholder={t('libraries.libraryNamePlaceholder')}
                      aria-label={t('libraries.libraryNamePlaceholder')}
                    />
                    <TextInput
                      id={newLibDescId}
                      value={newLibDesc}
                      onChange={(e) => setNewLibDesc(e.target.value)}
                      placeholder={t('libraries.libraryDescPlaceholder')}
                      aria-label={t('libraries.libraryDescPlaceholder')}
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
              const count = countsByLib[lib.id] ?? 0;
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
                        {t('libraries.symbolCount', { count: formatCount(count) as unknown as number })}
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-label={`${lib.name}: ${
                        lib.enabled ? t('libraries.enabled') : t('libraries.disabled')
                      }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleToggleLibrary(lib);
                      }}
                      className={`inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-[10px] border-[1.5px] px-3 py-1.5 text-[12px] font-bold transition-colors ${
                        lib.enabled
                          ? 'border-[var(--sem-success-border)] bg-[var(--sem-success-soft)] text-[var(--sem-success-deep)]'
                          : 'border-[var(--border-default)] bg-[var(--bg-well)] text-[var(--ink-secondary)]'
                      }`}
                    >
                      <Power className="h-3.5 w-3.5" aria-hidden="true" />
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
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] border-[1.5px] border-[#CFC2AB] bg-[var(--bg-card)] px-3 py-1.5 text-[13px] font-bold text-[var(--ink-primary)] shadow-[0_2px_0_#CFC2AB] transition-colors hover:bg-[var(--bg-card-sub)]"
                      >
                        <Download className="h-3.5 w-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />
                        <span>{t('libraries.exportZip')}</span>
                      </a>

                      {!lib.isBuiltin && (
                        <Button
                          variant="danger-soft"
                          size="sm"
                          iconLeft={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                          aria-label={`${t('common.delete')}: ${lib.name}`}
                          onClick={() => setPendingDeleteLibrary(lib)}
                          className="min-h-[44px]"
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
                        aria-label={`${t('libraries.moveUp')}: ${lib.name}`}
                        className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] border-[1.5px] border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--ink-secondary)] shadow-[0_1.5px_0_#D4C8B3] transition-colors hover:bg-[var(--bg-card-sub)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === libraries.length - 1 || busy}
                        onClick={() => void handleMovePriority(idx, 1)}
                        title={t('libraries.moveDown')}
                        aria-label={`${t('libraries.moveDown')}: ${lib.name}`}
                        className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] border-[1.5px] border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--ink-secondary)] shadow-[0_1.5px_0_#D4C8B3] transition-colors hover:bg-[var(--bg-card-sub)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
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
                  {t('libraries.symbolCount', { count: formatCount(selectedLibTotal) as unknown as number })}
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
                        id={symLabelId}
                        required
                        value={symLabel}
                        onChange={(e) => setSymLabel(e.target.value)}
                        placeholder={t('libraries.symbolLabel')}
                        aria-label={t('libraries.symbolLabel')}
                      />
                      <TextInput
                        id={symCatId}
                        required
                        list="setup-category-datalist"
                        value={symCat}
                        onChange={(e) => setSymCat(e.target.value)}
                        placeholder={i18n.language === 'en' ? 'Category' : 'Kategorie'}
                        aria-label={t('libraries.symbolCategory')}
                      />
                      <TextInput
                        id={symSubcatId}
                        list="setup-upload-subcategory-datalist"
                        value={symSubcategory}
                        onChange={(e) => setSymSubcategory(e.target.value)}
                        aria-label={t('libraries.symbolSubcategory')}
                        placeholder={t('libraries.symbolSubcategoryPlaceholder')}
                      />
                      <label
                        htmlFor={symFileId}
                        className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[11px] border-2 border-dashed border-[#BFB29A] bg-[#FFFFFF] px-3.5 py-2 text-[13px] font-bold text-[var(--brand-petrol-deep)] transition-colors hover:border-[var(--brand-petrol)] hover:bg-[var(--brand-petrol-soft)]/50"
                      >
                        <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="truncate">
                          {symFile ? symFile.name : t('symbolPicker.uploadImageLabel')}
                        </span>
                        <input
                          id={symFileId}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => setSymFile(e.target.files?.[0] ?? null)}
                        />
                      </label>
                      <TextInput
                        id={symTagsId}
                        value={symTags}
                        onChange={(e) => setSymTags(e.target.value)}
                        placeholder={t('libraries.symbolTags')}
                        aria-label={t('libraries.symbolTags')}
                      />
                      <TextInput
                        id={symSynonymsId}
                        value={symSynonyms}
                        onChange={(e) => setSymSynonyms(e.target.value)}
                        placeholder={t('libraries.symbolSynonyms')}
                        aria-label={t('libraries.symbolSynonyms')}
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
                        const catSymbols = pagedSymbols.filter(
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
                        const catInfo = categoryMetaInSelected.get(cat);
                        const catCount = catInfo?.count;
                        const categoryImageUrl =
                          appearance.customImageUrl ??
                          catInfo?.representativeImageUrl ??
                          appearance.imageUrl;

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
                                {categoryImageUrl ? (
                                  <img
                                    src={categoryImageUrl}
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
                                {catCount !== undefined && (
                                  <div className="font-mono tabular-nums text-[12px] font-semibold text-[var(--ink-muted)]">
                                    {t('libraries.symbolCount', {
                                      count: formatCount(catCount) as unknown as number,
                                    })}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[10px] border-[1.5px] border-[var(--border-default)] bg-[#FFFFFF] px-2.5 py-1 text-[12px] font-bold text-[var(--ink-primary)] hover:border-[var(--border-strong)]">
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
                                  className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[10px] border-[1.5px] border-[var(--border-default)] bg-[#FFFFFF] text-[var(--ink-secondary)] hover:bg-[var(--bg-card-sub)]"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                </button>
                              )}

                              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[10px] border-[1.5px] border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)] px-2.5 py-1 text-[12px] font-bold text-[var(--brand-petrol-deep)] hover:bg-[#D6EAEF]">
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
                                  className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[10px] border-[1.5px] border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] text-[var(--sem-danger-deep)] hover:bg-[#FADDDD]"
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

              {/* Search, Category Filter & Pagination Controls */}
              {selectedLibTotal > 0 && (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-1 flex-wrap items-center gap-2.5">
                    <div className="min-w-[200px] flex-1 sm:max-w-xs">
                      <TextInput
                        id={browserSearchId}
                        name="symbol-search"
                        type="search"
                        value={browserSearch}
                        onChange={(e) => setBrowserSearch(e.target.value)}
                        placeholder={
                          i18n.language === 'en' ? 'Search symbols…' : 'Symbole suchen…'
                        }
                        aria-label={t('symbolPicker.searchPlaceholder')}
                      />
                    </div>
                    <select
                      id={browserCategoryId}
                      name="symbol-category"
                      value={browserCategory}
                      onChange={(e) => setBrowserCategory(e.target.value)}
                      aria-label={t('libraries.symbolCategory')}
                      className="min-h-[44px] rounded-[11px] border-[1.5px] border-[var(--border-default)] bg-[#FFFFFF] px-3 py-2 text-[13.5px] font-bold text-[var(--ink-primary)] focus:border-[var(--brand-petrol)] focus:outline-none"
                    >
                      <option value="">{t('symbolPicker.allCategories')}</option>
                      {categoriesInSelected.map((cat) => {
                        const catCount = categoryMetaInSelected.get(cat)?.count;
                        const catLabel = t(`symbolPicker.categories.${cat}`, cat);
                        return (
                          <option key={cat} value={cat}>
                            {catCount !== undefined
                              ? `${catLabel} (${formatCount(catCount)})`
                              : catLabel}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[12.5px] font-semibold text-[var(--ink-secondary)] tabular-nums">
                      {totalFiltered === 0
                        ? '0'
                        : `${formatCount(clampedBrowserPage * ADMIN_PAGE_SIZE + 1)}–${formatCount(
                            Math.min(
                              (clampedBrowserPage + 1) * ADMIN_PAGE_SIZE,
                              totalFiltered
                            )
                          )} / ${formatCount(totalFiltered)}`}
                    </span>
                    {totalBrowserPages > 1 && (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={clampedBrowserPage <= 0 || loadingSymbols}
                          aria-label={
                            i18n.language === 'en' ? 'Previous page' : 'Vorherige Seite'
                          }
                          onClick={() => setBrowserPage((p) => Math.max(0, p - 1))}
                          className="min-h-[44px] min-w-[44px]"
                        >
                          ←
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={
                            clampedBrowserPage >= totalBrowserPages - 1 || loadingSymbols
                          }
                          aria-label={
                            i18n.language === 'en' ? 'Next page' : 'Nächste Seite'
                          }
                          onClick={() =>
                            setBrowserPage((p) => Math.min(totalBrowserPages - 1, p + 1))
                          }
                          className="min-h-[44px] min-w-[44px]"
                        >
                          →
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* 6-Column Laminated SymbolTile Browser */}
              {selectedLibTotal === 0 ? (
                <div className="py-10 text-center text-[15px] font-semibold text-[var(--ink-muted)]">
                  {t('libraries.emptyLibrary')}
                </div>
              ) : loadingSymbols && pagedSymbols.length === 0 ? (
                <div className="py-10 text-center text-[15px] font-semibold text-[var(--ink-muted)]">
                  {t('common.loading')}
                </div>
              ) : pagedSymbols.length === 0 ? (
                <div className="py-10 text-center text-[15px] font-semibold text-[var(--ink-muted)]">
                  {t('symbolPicker.noResults')}
                </div>
              ) : (
                <div
                  className={`grid grid-cols-2 gap-3 transition-opacity sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 ${
                    loadingSymbols ? 'opacity-65' : ''
                  }`}
                >
                  {pagedSymbols.map((sym) => {
                    const theme = resolveCategoryAppearance(
                      sym.category,
                      [selectedLibrary],
                      [sym]
                    ).theme;
                    const symPaths = getSymbolCategoryPaths(sym);
                    const primaryPathLabel = symPaths[0]
                      ? formatCategoryPath(symPaths[0])
                      : t(`symbolPicker.categories.${sym.category}`, sym.category);
                    const allPathsTitle = symPaths
                      .map((p) => formatCategoryPath(p))
                      .join('\n');
                    const extraCount = Math.max(0, symPaths.length - 1);
                    return (
                      <button
                        key={sym.id}
                        type="button"
                        onClick={() => openEditSymbol(sym)}
                        title={allPathsTitle}
                        className="group flex aspect-square cursor-pointer flex-col items-center justify-between gap-1.5 rounded-[12px] border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] p-2.5 text-center shadow-[0_2px_0_#D4C8B3] transition-all hover:-translate-y-[1px] hover:border-[var(--brand-petrol)] active:translate-y-[1px]"
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: theme.pillBorder }}
                            aria-hidden="true"
                          />
                          <span className="truncate text-[10px] font-bold text-[var(--ink-muted)]">
                            {primaryPathLabel}
                          </span>
                          {extraCount > 0 && (
                            <span className="shrink-0 rounded-[5px] bg-[var(--bg-well)] px-1 font-mono text-[9.5px] font-bold text-[var(--ink-secondary)]">
                              +{extraCount}
                            </span>
                          )}
                        </div>

                        <div className="flex min-h-0 flex-1 items-center justify-center p-1">
                          <img
                            src={sym.imageUrl}
                            alt={sym.label}
                            width={96}
                            height={96}
                            loading="lazy"
                            decoding="async"
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>

                        <div className="w-full">
                          <div className="line-clamp-2 text-[12.5px] font-bold leading-tight text-[var(--ink-primary)]">
                            {sym.label}
                          </div>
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
        closeLabel={t('common.close')}
        footer={
          <>
            {editingSym ? (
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
            {editError && <NoticeBanner tone="danger">{editError}</NoticeBanner>}
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex aspect-square h-24 w-24 shrink-0 items-center justify-center rounded-[12px] border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] p-2 shadow-[0_2px_0_#D4C8B3]">
                <img
                  src={editingSym.imageUrl}
                  alt={editingSym.label}
                  className="h-full w-full object-contain"
                />
              </div>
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
            </div>

            <div className="space-y-4">
              <FormField label={t('libraries.symbolLabel')} htmlFor={editLabelId} required>
                <TextInput
                  id={editLabelId}
                  required
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                  placeholder={t('libraries.symbolLabel')}
                />
              </FormField>

              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label={t('libraries.symbolCategory')} htmlFor={editCatId} required>
                  <TextInput
                    id={editCatId}
                    required
                    list="setup-category-datalist"
                    value={editCat}
                    onChange={(e) => setEditCat(e.target.value)}
                    placeholder={i18n.language === 'en' ? 'Category' : 'Kategorie'}
                  />
                </FormField>
                <FormField label={t('libraries.symbolSubcategory')} htmlFor={editSubcatId}>
                  <TextInput
                    id={editSubcatId}
                    list="setup-edit-subcategory-datalist"
                    value={editSubcategory}
                    onChange={(e) => setEditSubcategory(e.target.value)}
                    placeholder={t('libraries.symbolSubcategoryPlaceholder')}
                  />
                </FormField>
              </div>

              <FormField
                label="Kategoriepfade (ein Pfad pro Zeile, z. B. Bewegung > Verkehr > Landverkehr)"
                htmlFor={editPathsId}
              >
                <textarea
                  id={editPathsId}
                  rows={3}
                  value={editCategoryPathsText}
                  onChange={(e) => setEditCategoryPathsText(e.target.value)}
                  placeholder="Bewegung > Verkehr > Landverkehr"
                  className="w-full rounded-[11px] border-[1.5px] border-[var(--border-default)] bg-[#FFFFFF] px-3 py-2 font-mono text-[12.5px] font-semibold text-[var(--ink-primary)] focus:border-[var(--brand-petrol)] focus:outline-none"
                />
              </FormField>

              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label={t('libraries.symbolTags')} htmlFor={editTagsId}>
                  <TextInput
                    id={editTagsId}
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    placeholder={t('libraries.symbolTags')}
                  />
                </FormField>
                <FormField label={t('libraries.symbolSynonyms')} htmlFor={editSynonymsId}>
                  <TextInput
                    id={editSynonymsId}
                    value={editSynonyms}
                    onChange={(e) => setEditSynonyms(e.target.value)}
                    placeholder={t('libraries.symbolSynonyms')}
                  />
                </FormField>
              </div>

              {/* Dynamic Multi-Language Translations Editor */}
              <Card variant="well" padding="sm" className="space-y-2.5 overflow-x-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12px] font-extrabold tracking-[0.06em] text-[var(--ink-secondary)] uppercase">
                    {t('libraries.translationsTitle')}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    iconLeft={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={() =>
                      setEditTranslations((prev) => [...prev, { lang: '', label: '' }])
                    }
                    className="min-h-[44px]"
                  >
                    {t('libraries.addTranslation').replace(/^\+\s*/, '')}
                  </Button>
                </div>

                {editTranslations.map((row, rIdx) => (
                  <div key={rIdx} className="flex min-w-0 items-center gap-2">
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
                      aria-label={t('libraries.langCodePlaceholder')}
                      placeholder={t('libraries.langCodePlaceholder')}
                      className="font-mono !w-20 shrink-0 sm:!w-24"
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
                      aria-label={t('libraries.translatedLabelPlaceholder')}
                      placeholder={t('libraries.translatedLabelPlaceholder')}
                      className="min-w-0 flex-1"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEditTranslations((prev) => prev.filter((_, i) => i !== rIdx))
                      }
                      aria-label={`${t('common.delete')} (${row.lang || rIdx + 1})`}
                      className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--sem-danger-border)] bg-[var(--sem-danger-soft)] text-[var(--sem-danger-deep)] transition-colors hover:bg-[var(--sem-danger)] hover:text-[#FFFDF8]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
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
