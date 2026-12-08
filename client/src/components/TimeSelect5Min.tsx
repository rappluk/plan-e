import { X } from 'lucide-react';
import { useMemo } from 'react';

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const BASE_MINUTES = [
  '00',
  '05',
  '10',
  '15',
  '20',
  '25',
  '30',
  '35',
  '40',
  '45',
  '50',
  '55',
];

export interface TimeSelect5MinProps {
  value: string;
  onChange: (value: string) => void;
  allowEmpty?: boolean;
  required?: boolean;
  accent?: 'amber' | 'indigo' | 'blue' | 'slate';
  defaultHour?: string;
  id?: string;
  ariaLabelPrefix?: string;
  clearLabel?: string;
  className?: string;
}

const ACCENT_FOCUS: Record<NonNullable<TimeSelect5MinProps['accent']>, string> = {
  amber: 'focus:border-amber-500 focus:ring-2 focus:ring-amber-200',
  indigo: 'focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200',
  blue: 'focus:border-blue-500 focus:ring-2 focus:ring-blue-200',
  slate: 'focus:border-slate-500 focus:ring-2 focus:ring-slate-200',
};

/**
 * Touch-friendly 24h time picker using paired native `<select>` dropdowns for Hour (00-23)
 * and 5-minute Minute increments (00, 05, ..., 55).
 *
 * Native `<select>` guarantees 5-minute increments on iOS Safari, Android, and desktop
 * (unlike `<input type="time" step="300">`, which iOS Safari ignores).
 */
export function TimeSelect5Min({
  value,
  onChange,
  allowEmpty = false,
  required = false,
  accent = 'amber',
  defaultHour = '14',
  id,
  ariaLabelPrefix = 'Uhrzeit',
  clearLabel = 'Löschen',
  className = '',
}: TimeSelect5MinProps) {
  const { hour, minute } = useMemo(() => {
    const match = /^(\d{2}):(\d{2})$/.exec(value.trim());
    if (!match) {
      return { hour: '', minute: '' };
    }
    return { hour: match[1], minute: match[2] };
  }, [value]);

  const minuteOptions = useMemo(() => {
    if (minute && !BASE_MINUTES.includes(minute)) {
      return [...BASE_MINUTES, minute].sort((a, b) => Number(a) - Number(b));
    }
    return BASE_MINUTES;
  }, [minute]);

  const handleHourChange = (nextHour: string) => {
    if (!nextHour) {
      onChange('');
      return;
    }
    const nextMinute = minute || '00';
    onChange(`${nextHour}:${nextMinute}`);
  };

  const handleMinuteChange = (nextMinute: string) => {
    if (!nextMinute) {
      onChange('');
      return;
    }
    const nextHour = hour || defaultHour;
    onChange(`${nextHour}:${nextMinute}`);
  };

  const selectClasses = `min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-center text-base font-bold text-slate-900 tabular-nums transition focus:outline-none ${ACCENT_FOCUS[accent]}`;

  return (
    <div className={`flex items-center gap-1.5 ${className}`}>
      <select
        id={id}
        required={required && !allowEmpty}
        aria-label={`${ariaLabelPrefix} – Stunden`}
        value={hour}
        onChange={(e) => handleHourChange(e.target.value)}
        className={selectClasses}
      >
        {(allowEmpty || !hour) && <option value="">--</option>}
        {HOURS.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>

      <span
        aria-hidden="true"
        className="select-none px-0.5 text-lg font-black text-slate-500"
      >
        :
      </span>

      <select
        required={required && !allowEmpty}
        aria-label={`${ariaLabelPrefix} – Minuten`}
        value={minute}
        onChange={(e) => handleMinuteChange(e.target.value)}
        className={selectClasses}
      >
        {(allowEmpty || !minute) && <option value="">--</option>}
        {minuteOptions.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>

      {allowEmpty && value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label={clearLabel}
          title={clearLabel}
          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
