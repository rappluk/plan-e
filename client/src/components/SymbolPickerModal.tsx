import {
  formatLocalizedDate,
  rankSymbolsForPicker,
  type SlotType,
  type SymbolItem,
  type SymbolUsageStat,
} from '@plan-e/shared';
import { ImagePlus, Search, Sparkles, TrendingUp, Upload, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createCustomSymbol, recordSymbolUsage } from '../lib/api';

interface SymbolPickerModalProps {
  symbols: SymbolItem[];
  selectedSymbolId?: string;
  initialCategory?: string;
  slotId?: string;
  slotType?: SlotType;
  planDate?: string;
  usageStats?: SymbolUsageStat[];
  onSymbolCreated?: (symbol: SymbolItem) => void;
  onSelect: (symbol: SymbolItem) => void;
  onClose: () => void;
}

const KNOWN_CATEGORIES = [
  'appointments',
  'activities',
  'food',
  'meals',
  'duties',
  'therapy',
  'hygiene',
];

export function SymbolPickerModal({
  symbols,
  selectedSymbolId,
  initialCategory,
  slotId,
  slotType,
  planDate,
  usageStats = [],
  onSymbolCreated,
  onSelect,
  onClose,
}: SymbolPickerModalProps) {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>(() => {
    if (initialCategory && symbols.some((s) => s.category === initialCategory)) {
      return initialCategory;
    }
    return 'all';
  });

  // Inline custom symbol upload panel
  const [showUpload, setShowUpload] = useState(false);
  const [uploadLabel, setUploadLabel] = useState('');
  const [uploadCategory, setUploadCategory] = useState(initialCategory || 'activities');
  const [isOneOff, setIsOneOff] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const categories = useMemo(() => {
    const set = new Set(symbols.map((s) => s.category));
    return Array.from(set);
  }, [symbols]);

  const categorySuggestions = useMemo(() => {
    return Array.from(new Set([...KNOWN_CATEGORIES, ...categories]));
  }, [categories]);

  const ranked = useMemo(
    () =>
      rankSymbolsForPicker({
        symbols,
        usageStats,
        slotId,
        slotType,
        activeCategory: category,
        preferredCategory: initialCategory,
        query,
      }),
    [symbols, usageStats, slotId, slotType, category, initialCategory, query]
  );

  const handleChoose = (sym: SymbolItem) => {
    void recordSymbolUsage({ symbolId: sym.id, slotId }).catch(() => {});
    onSelect(sym);
  };

  const handleInlineUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile || !uploadLabel.trim() || uploading) return;
    setUploading(true);
    setUploadError(null);
    try {
      const created = await createCustomSymbol({
        file: uploadFile,
        label: uploadLabel.trim(),
        category: uploadCategory.trim() || 'activities',
        validForDate: isOneOff && planDate ? planDate : undefined,
      });
      onSymbolCreated?.(created);
      handleChoose(created);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
      <div className="flex max-h-[90dvh] w-[90vw] max-w-6xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <h2 className="text-xl font-black text-slate-900">{t('symbolPicker.title')}</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowUpload((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-indigo-200 bg-indigo-50 px-3.5 py-2 text-sm font-bold text-indigo-800 hover:bg-indigo-100"
            >
              <ImagePlus className="h-4 w-4" />
              <span>{t('symbolPicker.uploadOwnBtn')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {showUpload && (
          <form
            onSubmit={(e) => void handleInlineUpload(e)}
            className="space-y-3 border-b border-indigo-100 bg-indigo-50/60 px-6 py-4"
          >
            <div className="text-sm font-extrabold text-indigo-950">
              {t('symbolPicker.uploadTitle')}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="text"
                required
                value={uploadLabel}
                onChange={(e) => setUploadLabel(e.target.value)}
                placeholder={t('symbolPicker.uploadLabelPlaceholder')}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
              />
              <input
                type="text"
                required
                list="picker-category-options"
                value={uploadCategory}
                onChange={(e) => setUploadCategory(e.target.value)}
                placeholder={t('symbolPicker.uploadCategoryPlaceholder')}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
              />
              <datalist id="picker-category-options">
                {categorySuggestions.map((cat) => (
                  <option key={cat} value={cat}>
                    {t(`symbolPicker.categories.${cat}`, cat)}
                  </option>
                ))}
              </datalist>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-indigo-300 bg-white px-3 py-2 text-xs font-bold text-indigo-800 hover:bg-indigo-50">
                <Upload className="h-4 w-4" />
                <span className="truncate">
                  {uploadFile ? uploadFile.name : t('symbolPicker.uploadImageLabel')}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  required
                  className="hidden"
                  onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>
            {planDate && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setIsOneOff(false)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    !isOneOff
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {t('symbolPicker.uploadScopePermanent')}
                </button>
                <button
                  type="button"
                  onClick={() => setIsOneOff(true)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    isOneOff
                      ? 'bg-amber-500 text-white'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {t('symbolPicker.uploadScopeOneOff', {
                    date: formatLocalizedDate(planDate, i18n.language),
                  })}
                </button>
              </div>
            )}
            {uploadError && (
              <div className="text-xs font-bold text-rose-600">{uploadError}</div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowUpload(false)}
                className="rounded-xl px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-white"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={uploading || !uploadFile || !uploadLabel.trim()}
                className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-extrabold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {t('symbolPicker.uploadSubmit')}
              </button>
            </div>
          </form>
        )}

        <div className="space-y-3 border-b border-slate-100 bg-slate-50 px-6 py-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-3 left-3.5 h-5 w-5 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('symbolPicker.searchPlaceholder')}
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-4 pl-11 text-base focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={`rounded-full px-3.5 py-1 text-sm font-medium ${
                category === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100'
              }`}
            >
              {t('symbolPicker.allCategories')}
            </button>
            {categories.map((cat) => {
              const isSuggested = ranked.suggestedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1 text-sm font-medium ${
                    category === cat
                      ? 'bg-slate-900 text-white'
                      : isSuggested
                        ? 'bg-amber-50 text-amber-900 ring-1 ring-amber-300 hover:bg-amber-100'
                        : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {isSuggested && <Sparkles className="h-3.5 w-3.5 text-amber-500" />}
                  <span>{t(`symbolPicker.categories.${cat}`, cat)}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {/* Frequently Chosen Strip (Context + Frequency Smart Picker v1) */}
          {ranked.topFrequent.length > 0 && (
            <div className="space-y-2.5 rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
              <div className="flex items-center gap-1.5 text-xs font-extrabold tracking-wider text-amber-900 uppercase">
                <TrendingUp className="h-4 w-4" />
                <span>{t('symbolPicker.frequentTitle')}</span>
              </div>
              <div className="flex flex-wrap gap-3">
                {ranked.topFrequent.map((sym) => (
                  <button
                    key={`freq-${sym.id}`}
                    type="button"
                    onClick={() => handleChoose(sym)}
                    className={`flex w-32 flex-col items-center gap-1.5 rounded-2xl border-2 bg-white p-2.5 text-center transition hover:shadow-md ${
                      sym.id === selectedSymbolId
                        ? 'border-blue-600 bg-blue-50'
                        : 'border-amber-200 hover:border-amber-400'
                    }`}
                  >
                    <img
                      src={sym.imageUrl}
                      alt={sym.label}
                      className="h-24 w-24 object-contain"
                    />
                    <span className="line-clamp-1 text-xs font-extrabold text-slate-900">
                      {sym.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Main Giant Symbol Grid */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {ranked.results.map((sym) => {
              const isSelected = sym.id === selectedSymbolId;
              return (
                <button
                  key={sym.id}
                  type="button"
                  onClick={() => handleChoose(sym)}
                  className={`flex flex-col items-center gap-3 rounded-2xl border-2 p-4 text-center transition hover:shadow-md ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50'
                      : 'border-slate-200 bg-white hover:border-slate-400'
                  }`}
                >
                  <img
                    src={sym.imageUrl}
                    alt={sym.label}
                    className="h-32 w-32 object-contain"
                  />
                  <span className="text-base font-extrabold text-slate-900">
                    {sym.label}
                  </span>
                </button>
              );
            })}
            {ranked.results.length === 0 && (
              <div className="col-span-full py-10 text-center text-slate-500">
                {t('symbolPicker.noResults')}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
