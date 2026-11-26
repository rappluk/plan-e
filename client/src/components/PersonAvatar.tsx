import type { Person, ResolvedPerson } from '@plan-e/shared';
import { UserCheck, UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface PersonAvatarProps {
  person: Person | ResolvedPerson;
  size?: 'sm' | 'md' | 'lg';
  onRemove?: () => void;
}

export function PersonAvatar({ person, size = 'md', onRemove }: PersonAvatarProps) {
  const { t } = useTranslation();
  const isPlaceholder = 'isPlaceholder' in person && Boolean(person.isPlaceholder);
  const displayName = isPlaceholder ? t('common.unknownPerson') : person.name;
  const initials = displayName
    .split(/\s+/)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .slice(0, 2)
    .join('');

  const sizeClasses = {
    sm: 'h-8 w-8 text-xs',
    md: 'h-11 w-11 text-sm',
    lg: 'h-16 w-16 text-lg',
  }[size];

  return (
    <div
      className={`inline-flex items-center gap-2.5 rounded-xl border-2 bg-white px-2.5 py-1.5 shadow-xs ${
        isPlaceholder ? 'border-dashed border-slate-300 opacity-75' : ''
      }`}
      style={{ borderColor: isPlaceholder ? undefined : person.colorHex }}
    >
      {person.photoUrl ? (
        <img
          src={person.photoUrl}
          alt={displayName}
          className={`${sizeClasses} rounded-full object-cover`}
        />
      ) : (
        <div
          className={`${sizeClasses} flex shrink-0 items-center justify-center rounded-full font-bold text-white`}
          style={{ backgroundColor: isPlaceholder ? '#94a3b8' : person.colorHex }}
        >
          {initials || <UserRound className="h-4 w-4" />}
        </div>
      )}

      <div className="min-w-0">
        <div className="truncate font-semibold text-slate-900">{displayName}</div>
        <div className="flex items-center gap-1 text-xs text-slate-500">
          {person.role === 'staff' ? (
            <>
              <UserCheck className="h-3 w-3 text-emerald-600" />
              <span>{t('common.staff')}</span>
            </>
          ) : (
            <span>{t('common.clients')}</span>
          )}
        </div>
      </div>

      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="ml-1 rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
          aria-label={t('common.delete')}
        >
          ×
        </button>
      )}
    </div>
  );
}
