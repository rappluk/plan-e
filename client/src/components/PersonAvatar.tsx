import type { Person, ResolvedPerson } from '@plan-e/shared';
import { UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface PersonAvatarProps {
  person: Person | ResolvedPerson;
  size?: 'sm' | 'md' | 'lg';
  onRemove?: () => void;
  frameTone?: 'default' | 'teal';
}

export function PersonAvatar({
  person,
  size = 'md',
  onRemove,
  frameTone = 'default',
}: PersonAvatarProps) {
  const { t } = useTranslation();
  const isPlaceholder = 'isPlaceholder' in person && Boolean(person.isPlaceholder);
  const isStaff = person.role === 'staff';
  const displayName = isPlaceholder ? t('common.unknownPerson') : person.name;
  const initials = displayName
    .split(/\s+/)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .slice(0, 2)
    .join('');

  const sizeConfig = {
    sm: {
      card: 'w-22 rounded-xl p-1 gap-1',
      portrait: 'h-14 w-14 text-lg',
      nameText: 'text-xs leading-tight font-bold',
    },
    md: {
      card: 'w-28 rounded-2xl p-1.5 gap-1',
      portrait: 'h-20 w-20 text-2xl',
      nameText: 'text-sm leading-tight font-extrabold',
    },
    lg: {
      card: 'w-36 rounded-2xl p-1.5 gap-1.5',
      portrait: 'h-28 w-28 text-3xl',
      nameText: 'text-base leading-tight font-extrabold',
    },
  }[size];

  // Frame colors and shapes are strictly reserved for role differentiation:
  // Staff -> Emerald + rounded-square frame
  // Client -> Blue (or teal when due for a duty) + circular frame
  const cardClasses = isPlaceholder
    ? 'border-2 border-dashed border-slate-300 bg-slate-100 opacity-80'
    : isStaff
      ? 'border-2 border-emerald-500 bg-emerald-50/85'
      : frameTone === 'teal'
        ? 'border-2 border-teal-500 bg-teal-50/85'
        : 'border-2 border-blue-500 bg-sky-50/85';

  const portraitClasses = isPlaceholder
    ? 'rounded-full border-4 border-slate-300 bg-slate-400 text-white'
    : isStaff
      ? 'rounded-2xl border-4 border-emerald-600 bg-emerald-700 text-white'
      : frameTone === 'teal'
        ? 'rounded-full border-4 border-teal-600 bg-teal-600 text-white'
        : 'rounded-full border-4 border-blue-600 bg-blue-600 text-white';

  return (
    <div
      className={`relative inline-flex flex-col items-center text-center shadow-xs ${sizeConfig.card} ${cardClasses}`}
    >
      {onRemove && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="absolute -top-2 -right-2 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-slate-300 bg-white text-sm font-bold text-slate-600 shadow-xs hover:border-rose-400 hover:bg-rose-50 hover:text-rose-600"
          aria-label={t('common.delete')}
        >
          ×
        </button>
      )}

      <div className="shrink-0">
        {person.photoUrl ? (
          <img
            src={person.photoUrl}
            alt={displayName}
            draggable={false}
            className={`${sizeConfig.portrait} pointer-events-none select-none object-cover`}
          />
        ) : (
          <div
            className={`${sizeConfig.portrait} flex items-center justify-center font-black tracking-tight`}
          >
            {initials || <UserRound className="h-1/2 w-1/2" />}
          </div>
        )}
      </div>

      <div className="w-full min-w-0">
        <div className={`truncate text-slate-900 ${sizeConfig.nameText}`}>{displayName}</div>
      </div>
    </div>
  );
}
