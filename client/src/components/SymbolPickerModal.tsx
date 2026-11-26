import type { SymbolItem } from '@plan-e/shared';
import { Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface SymbolPickerModalProps {
  symbols: SymbolItem[];
  selectedSymbolId?: string;
  onSelect: (symbol: SymbolItem) => void;
  onClose: () => void;
}

export function SymbolPickerModal({
  symbols,
  selectedSymbolId,
  onSelect,
  onClose,
}: SymbolPickerModalProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');

  const categories = useMemo(() => {
    const set = new Set(symbols.map((s) => s.category));
    return Array.from(set);
  }, [symbols]);

  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return symbols.filter((s) => {
      if (category !== 'all' && s.category !== category) return false;
      if (!normalizedQuery) return true;
      const haystack = [s.label, s.category, ...s.tags, ...s.synonyms]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [symbols, query, category]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-xl font-bold text-slate-900">{t('symbolPicker.title')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3 border-b border-slate-100 bg-slate-50 px-6 py-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-3 left-3.5 h-5 w-5 text-slate-400" />
            <input
              type="text"
              autoFocus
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
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-full px-3.5 py-1 text-sm font-medium ${
                  category === cat
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100'
                }`}
              >
                {t(`symbolPicker.categories.${cat}`, cat)}
              </button>
            ))}
          </div>
        </div>

        <div className="grid flex-1 grid-cols-2 gap-3 overflow-y-auto p-6 sm:grid-cols-3 md:grid-cols-4">
          {filtered.map((sym) => {
            const isSelected = sym.id === selectedSymbolId;
            return (
              <button
                key={sym.id}
                type="button"
                onClick={() => onSelect(sym)}
                className={`flex flex-col items-center gap-2 rounded-2xl border-2 p-3 text-center transition hover:shadow-md ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50'
                    : 'border-slate-200 bg-white hover:border-slate-400'
                }`}
              >
                <img
                  src={sym.imageUrl}
                  alt={sym.label}
                  className="h-20 w-20 object-contain"
                />
                <span className="font-semibold text-slate-900">{sym.label}</span>
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div className="col-span-full py-10 text-center text-slate-500">
              {t('symbolPicker.noResults')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
