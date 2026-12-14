import {
  KNOWN_SYMBOL_CATEGORIES,
  resolveCategoryAppearance,
  type SymbolItem,
  type SymbolLibrary,
  type SymbolReference,
} from '@plan-e/shared';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  Download,
  Images,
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
      await load();
    } catch (err) {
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
      setEditingSym(null);
      await load();
    } catch (err) {
      if (err instanceof ConflictError) {
        setConflictRefs(err.references);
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
    <div className="flex h-dvh flex-col overflow-hidden bg-indigo-50/30">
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

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        <main className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        {statusBanner && (
          <div className="flex items-center justify-between rounded-2xl border-2 border-indigo-300 bg-indigo-50 px-5 py-3 text-sm font-bold text-indigo-950">
            <span>{statusBanner}</span>
            <button type="button" onClick={() => setStatusBanner(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {conflictRefs && (
          <div className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">
            <div className="flex items-center gap-2 font-extrabold">
              <AlertTriangle className="h-4 w-4" />
              <span>{t('libraries.inUseError')}</span>
            </div>
            <ul className="mt-2 list-disc pl-6 text-xs font-semibold">
              {conflictRefs.map((ref, idx) => (
                <li key={idx}>
                  {ref.kind}: {ref.label}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Top Bar: Create Library + Import .zip */}
        <section className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={(e) => void handleCreateLibrary(e)}
            className="flex flex-col justify-between gap-4 rounded-3xl border-4 border-indigo-400 bg-white p-6 shadow-xs lg:col-span-2"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-600 text-white">
                <Images className="h-6 w-6" />
              </div>
              <h2 className="text-xl font-black text-slate-900">
                {t('libraries.newLibraryTitle')}
              </h2>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={newLibName}
                onChange={(e) => setNewLibName(e.target.value)}
                placeholder={t('libraries.libraryNamePlaceholder')}
                className="rounded-xl border-2 border-slate-300 px-3.5 py-2.5 text-sm font-medium focus:border-indigo-600 focus:outline-none"
              />
              <input
                type="text"
                value={newLibDesc}
                onChange={(e) => setNewLibDesc(e.target.value)}
                placeholder={t('libraries.libraryDescPlaceholder')}
                className="rounded-xl border-2 border-slate-300 px-3.5 py-2.5 text-sm font-medium focus:border-indigo-600 focus:outline-none"
              />
            </div>

            <div>
              <button
                type="submit"
                disabled={busy || !newLibName.trim()}
                className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>{t('libraries.createLibrary')}</span>
              </button>
            </div>
          </form>

          {/* .zip Import Card */}
          <label className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-3xl border-4 border-dashed border-indigo-300 bg-white p-6 text-center shadow-xs transition hover:border-indigo-500 hover:bg-indigo-50/50">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700">
              <Archive className="h-7 w-7" />
            </div>
            <div className="text-base font-black text-slate-900">
              {busy ? t('libraries.importing') : t('libraries.importZip')}
            </div>
            <span className="text-xs font-medium text-slate-500">.plan-e-lib.zip / .zip</span>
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

        {/* Libraries Grid (Ordered by conceptKey Priority) */}
        <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {libraries.map((lib, idx) => {
            const isSelected = lib.id === selectedLibId;
            const count = countsByLib.get(lib.id) ?? 0;
            return (
              <div
                key={lib.id}
                onClick={() => setSelectedLibId(lib.id)}
                className={`cursor-pointer rounded-3xl border-3 p-5 transition ${
                  isSelected
                    ? 'border-indigo-600 bg-white shadow-md'
                    : 'border-slate-200 bg-white/80 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-black text-indigo-900">
                        {t('libraries.priorityRank', { rank: idx + 1 })}
                      </span>
                      <h3 className="text-lg font-black text-slate-900">{lib.name}</h3>
                      {lib.isBuiltin && (
                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-extrabold text-slate-700 uppercase">
                          {t('libraries.builtinBadge')}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{lib.description}</p>
                    <div className="mt-2 text-xs font-bold text-indigo-700">
                      {t('libraries.symbolCount', { count })}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleToggleLibrary(lib);
                    }}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold ${
                      lib.enabled
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" />
                    <span>
                      {lib.enabled ? t('libraries.enabled') : t('libraries.disabled')}
                    </span>
                  </button>
                </div>

                <div
                  className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <a
                      href={getLibraryExportUrl(lib.id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{t('libraries.exportZip')}</span>
                    </a>

                    {!lib.isBuiltin && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteLibrary(lib)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{t('common.delete')}</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0 || busy}
                      onClick={() => void handleMovePriority(idx, -1)}
                      title={t('libraries.moveUp')}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === libraries.length - 1 || busy}
                      onClick={() => void handleMovePriority(idx, 1)}
                      title={t('libraries.moveDown')}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </section>

        {/* Symbols inside Selected Library */}
        {selectedLibrary && (
          <section className="space-y-6 rounded-3xl border-2 border-slate-200 bg-white p-7 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <h2 className="text-2xl font-black text-slate-900">
                {selectedLibrary.name}
              </h2>
              <span className="text-sm font-bold text-slate-500">
                {t('libraries.symbolCount', { count: symbolsInSelected.length })}
              </span>
            </div>

            {/* Add Symbol to Library */}
            {!selectedLibrary.isBuiltin && (
              <form
                onSubmit={(e) => void handleUploadSymbol(e)}
                className="space-y-4 rounded-2xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 p-5"
              >
                <div className="text-sm font-black text-indigo-950">
                  {t('libraries.addSymbolTitle')}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <input
                    type="text"
                    required
                    value={symLabel}
                    onChange={(e) => setSymLabel(e.target.value)}
                    placeholder={t('libraries.symbolLabel')}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    required
                    list="setup-category-datalist"
                    value={symCat}
                    onChange={(e) => setSymCat(e.target.value)}
                    placeholder={t('libraries.symbolCategory')}
                    className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    list="setup-upload-subcategory-datalist"
                    value={symSubcategory}
                    onChange={(e) => setSymSubcategory(e.target.value)}
                    aria-label={t('libraries.symbolSubcategory')}
                    placeholder={t('libraries.symbolSubcategoryPlaceholder')}
                    className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-indigo-300 bg-white px-3 py-2 text-xs font-bold text-indigo-800 hover:bg-indigo-50">
                    <Upload className="h-4 w-4" />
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
                  <input
                    type="text"
                    list="setup-concept-datalist"
                    value={symConceptKey}
                    onChange={(e) => setSymConceptKey(e.target.value)}
                    placeholder={t('libraries.symbolConceptKey')}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={symTags}
                    onChange={(e) => setSymTags(e.target.value)}
                    placeholder={t('libraries.symbolTags')}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={symSynonyms}
                    onChange={(e) => setSymSynonyms(e.target.value)}
                    placeholder={t('libraries.symbolSynonyms')}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || !symFile || !symLabel.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>{t('libraries.uploadSymbolBtn')}</span>
                </button>
              </form>
            )}

            {/* Category Color & Image Customization */}
            {categoriesInSelected.length > 0 && (
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    {t('libraries.categorySettingsTitle')}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {t('libraries.categorySettingsHint')}
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {categoriesInSelected.map((cat) => {
                    const catSymbols = symbolsInSelected.filter((s) => s.category === cat);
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
                        className="flex flex-col justify-between gap-2.5 rounded-2xl border bg-white p-3"
                        style={{
                          borderColor: appearance.theme.zoneBorder,
                          backgroundColor: `${appearance.theme.zoneBg}40`,
                        }}
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-1">
                            {appearance.imageUrl ? (
                              <img
                                src={appearance.imageUrl}
                                alt={catLabel}
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <Images className="h-5 w-5 text-slate-400" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-black text-slate-900">
                              {catLabel}
                            </div>
                            <div className="text-xs font-semibold text-slate-500">
                              {t('libraries.symbolCount', { count: catSymbols.length })}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50">
                            <input
                              type="color"
                              value={activeColor}
                              disabled={busy}
                              aria-label={t('libraries.categoryColorAria', { category: catLabel })}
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
                                void handleCategoryColorChange(selectedLibrary.id, cat, null)
                              }
                              title={t('libraries.categoryColorReset')}
                              aria-label={t('libraries.categoryColorReset')}
                              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-600 hover:bg-slate-100"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                          )}

                          <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-800 hover:bg-indigo-100">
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
                              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Giant Visual Symbol Grid */}
            {symbolsInSelected.length === 0 ? (
              <div className="py-10 text-center text-slate-500">
                {t('libraries.emptyLibrary')}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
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
                      className="flex flex-col items-center gap-2.5 rounded-2xl border-2 border-slate-200 bg-slate-50/70 p-4 text-center transition hover:border-indigo-400 hover:bg-white hover:shadow-md"
                    >
                      <span
                        className="max-w-full truncate rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold"
                        style={{
                          backgroundColor: theme.pillBg,
                          borderColor: theme.pillBorder,
                          color: theme.pillText,
                        }}
                      >
                        {subLabel ? `${catLabel} › ${subLabel}` : catLabel}
                      </span>
                      <img
                        src={sym.imageUrl}
                        alt={sym.label}
                        className="h-28 w-28 object-contain"
                      />
                      <span className="text-sm font-extrabold text-slate-900">
                        {sym.label}
                      </span>
                      {sym.conceptKey && (
                        <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                          {sym.conceptKey}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}
        </main>
      </div>

      {/* Edit Symbol Modal */}
      {editingSym && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form
            onSubmit={(e) => void handleSaveSymbolEdit(e)}
            className="max-h-[90%] w-[90vw] max-w-3xl space-y-4 overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-black text-slate-900">
                {t('libraries.editSymbolTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setEditingSym(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex items-center gap-4">
              <img
                src={editingSym.imageUrl}
                alt={editingSym.label}
                className="h-24 w-24 rounded-2xl border border-slate-200 object-contain p-2"
              />
              {!editingSym.imageUrl.startsWith('/media/builtin/') && (
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100">
                  <Upload className="h-4 w-4" />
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

            <div className="space-y-3">
              <input
                type="text"
                required
                value={editLabel}
                onChange={(e) => setEditLabel(e.target.value)}
                placeholder={t('libraries.symbolLabel')}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-bold"
              />
              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  required
                  list="setup-category-datalist"
                  value={editCat}
                  onChange={(e) => setEditCat(e.target.value)}
                  placeholder={t('libraries.symbolCategory')}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
                <input
                  type="text"
                  list="setup-edit-subcategory-datalist"
                  value={editSubcategory}
                  onChange={(e) => setEditSubcategory(e.target.value)}
                  aria-label={t('libraries.symbolSubcategory')}
                  placeholder={t('libraries.symbolSubcategoryPlaceholder')}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
                <input
                  type="text"
                  list="setup-concept-datalist"
                  value={editConceptKey}
                  onChange={(e) => setEditConceptKey(e.target.value)}
                  placeholder={t('libraries.symbolConceptKey')}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <input
                type="text"
                value={editTags}
                onChange={(e) => setEditTags(e.target.value)}
                placeholder={t('libraries.symbolTags')}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
              <input
                type="text"
                value={editSynonyms}
                onChange={(e) => setEditSynonyms(e.target.value)}
                placeholder={t('libraries.symbolSynonyms')}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />

              {/* Dynamic Multi-Language Translations Editor */}
              <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-700">
                    {t('libraries.translationsTitle')}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditTranslations((prev) => [...prev, { lang: '', label: '' }])
                    }
                    className="text-xs font-bold text-indigo-700 hover:underline"
                  >
                    {t('libraries.addTranslation')}
                  </button>
                </div>

                {editTranslations.map((row, rIdx) => (
                  <div key={rIdx} className="flex items-center gap-2">
                    <input
                      type="text"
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
                      className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
                    />
                    <input
                      type="text"
                      value={row.label}
                      onChange={(e) =>
                        setEditTranslations((prev) =>
                          prev.map((item, i) =>
                            i === rIdx ? { ...item, label: e.target.value } : item
                          )
                        )
                      }
                      placeholder={t('libraries.translatedLabelPlaceholder')}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEditTranslations((prev) => prev.filter((_, i) => i !== rIdx))
                      }
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Read-Only customProps from manifest.json */}
              {Object.keys(editingSym.customProps ?? {}).length > 0 && (
                <div className="space-y-1 rounded-2xl border border-slate-200 bg-slate-100 p-3">
                  <div className="text-[11px] font-bold text-slate-600">
                    {t('libraries.customPropsReadonly')}
                  </div>
                  <pre className="overflow-x-auto text-[11px] text-slate-700">
                    {JSON.stringify(editingSym.customProps, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-2">
              {!editingSym.imageUrl.startsWith('/media/builtin/') ? (
                <button
                  type="button"
                  onClick={() => void handleDeleteSymbol(editingSym)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>{t('common.delete')}</span>
                </button>
              ) : (
                <span />
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingSym(null)}
                  className="rounded-xl px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-extrabold text-white hover:bg-indigo-700"
                >
                  {t('common.save')}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
      {/* Confirm Category Image Removal Modal */}
      {pendingDeleteCategoryImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPendingDeleteCategoryImage(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-3xl bg-white p-6 shadow-2xl"
          >
            <h3 className="text-lg font-black text-slate-900">
              {t('libraries.categoryImageRemoveConfirmTitle')}
            </h3>
            <p className="text-sm text-slate-600">
              {t('libraries.categoryImageRemoveConfirmBody', {
                category: t(
                  `symbolPicker.categories.${pendingDeleteCategoryImage.category}`,
                  pendingDeleteCategoryImage.category
                ),
              })}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingDeleteCategoryImage(null)}
                className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmDeleteCategoryImage()}
                className="min-h-[44px] rounded-xl bg-rose-600 px-5 py-2 text-sm font-extrabold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {t('libraries.categoryImageRemove')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
