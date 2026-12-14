import type { Person, ResolvedPerson } from '@plan-e/shared';
import { Trash2, UserRound, X } from 'lucide-react';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { FittedCardLabel } from './FittedCardLabel';

export interface PersonAvatarProps {
  person: Person | ResolvedPerson;
  size?: 'sm' | 'md' | 'lg';
  onRemove?: () => void;
  removeIcon?: 'x' | 'trash';
  frameTone?: 'default' | 'teal';
  lang?: string;
  showLabel?: boolean;
}

export const PersonAvatar = memo(function PersonAvatar({
  person,
  size = 'md',
  onRemove,
  removeIcon = 'x',
  frameTone = 'default',
  lang,
  showLabel = true,
}: PersonAvatarProps) {
  const { t, i18n } = useTranslation();
  const resolvedLang = lang ?? i18n.language ?? 'de';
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
      card: 'h-22 w-22 rounded-xl pt-1 px-1',
      cardNoLabel: 'h-22 w-22 rounded-xl p-1',
      circle: 'h-[66px] w-[66px]',
      circleNoLabel: 'h-[74px] w-[74px]',
      portraitBorder: 'border-[3px]',
      initialsText: 'text-lg',
      initialsTextNoLabel: 'text-xl',
      pillPosition: 'inset-x-0.5 bottom-0.5 px-1.5',
      baseFontPx: 11,
      minFontPx: 8,
      labelHeightPx: 18,
      lineHeight: 1.05,
      nameWeight: 'font-bold',
    },
    md: {
      card: 'h-28 w-28 rounded-2xl pt-1.5 px-1.5',
      cardNoLabel: 'h-28 w-28 rounded-2xl p-1.5',
      circle: 'h-[84px] w-[84px]',
      circleNoLabel: 'h-[94px] w-[94px]',
      portraitBorder: 'border-4',
      initialsText: 'text-2xl',
      initialsTextNoLabel: 'text-3xl',
      pillPosition: 'inset-x-1 bottom-1 px-2',
      baseFontPx: 12.5,
      minFontPx: 9,
      labelHeightPx: 21,
      lineHeight: 1.08,
      nameWeight: 'font-extrabold',
    },
    lg: {
      card: 'h-36 w-36 rounded-2xl pt-2 px-2',
      cardNoLabel: 'h-36 w-36 rounded-2xl p-2',
      circle: 'h-[110px] w-[110px]',
      circleNoLabel: 'h-[122px] w-[122px]',
      portraitBorder: 'border-4',
      initialsText: 'text-3xl',
      initialsTextNoLabel: 'text-4xl',
      pillPosition: 'inset-x-1.5 bottom-1.5 px-2.5',
      baseFontPx: 14.5,
      minFontPx: 10,
      labelHeightPx: 25,
      lineHeight: 1.1,
      nameWeight: 'font-extrabold',
    },
  }[size];

  // Frame colors are strictly reserved for role differentiation:
  // Staff -> Emerald, Client -> Blue (or teal when due for a duty).
  // All person portraits use an explicit circular (rounded-full) picture frame positioned
  // cleanly inside the square card. When labels are visible, a slim bottom overlay name pill
  // grazes only the lower rim; when labels are hidden, the circular portrait expands and
  // centers symmetrically inside the square card.
  const cardClasses = isPlaceholder
    ? 'border-2 border-dashed border-slate-300 bg-slate-100 opacity-80'
    : isStaff
      ? 'border-2 border-emerald-500 bg-emerald-50/85'
      : frameTone === 'teal'
        ? 'border-2 border-teal-500 bg-teal-50/85'
        : 'border-2 border-blue-500 bg-sky-50/85';

  const portraitClasses = isPlaceholder
    ? `rounded-full ${sizeConfig.portraitBorder} border-slate-300 bg-slate-400 text-white`
    : isStaff
      ? `rounded-full ${sizeConfig.portraitBorder} border-emerald-600 bg-emerald-700 text-white`
      : frameTone === 'teal'
        ? `rounded-full ${sizeConfig.portraitBorder} border-teal-600 bg-teal-600 text-white`
        : `rounded-full ${sizeConfig.portraitBorder} border-blue-600 bg-blue-600 text-white`;

  const pillClasses = isPlaceholder
    ? 'bg-white/95 ring-1 ring-slate-300/90 text-slate-700'
    : isStaff
      ? 'bg-white/95 ring-1 ring-emerald-500/60 text-slate-900'
      : frameTone === 'teal'
        ? 'bg-white/95 ring-1 ring-teal-500/60 text-slate-900'
        : 'bg-white/95 ring-1 ring-blue-500/60 text-slate-900';

  return (
    <div
      title={!showLabel ? displayName : undefined}
      aria-label={!showLabel ? displayName : undefined}
      className={`relative inline-flex shrink-0 justify-center text-center shadow-xs ${
        showLabel
          ? `items-start ${sizeConfig.card}`
          : `items-center ${sizeConfig.cardNoLabel}`
      } ${cardClasses}`}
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
          className="absolute -top-2 -right-2 z-20 flex h-6 w-6 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-600 shadow-xs hover:border-rose-400 hover:bg-rose-50 hover:text-rose-600"
          aria-label={t('common.delete')}
        >
          {removeIcon === 'trash' ? (
            <Trash2 className="h-3.5 w-3.5" />
          ) : (
            <X className="h-3.5 w-3.5" />
          )}
        </button>
      )}

      <div
        className={`shrink-0 overflow-hidden ${
          showLabel ? sizeConfig.circle : sizeConfig.circleNoLabel
        } ${portraitClasses}`}
      >
        {person.photoUrl ? (
          <img
            src={person.photoUrl}
            alt={displayName}
            draggable={false}
            decoding="async"
            className="pointer-events-none h-full w-full select-none object-cover"
          />
        ) : (
          <div
            className={`flex h-full w-full items-center justify-center font-black tracking-tight ${
              showLabel ? sizeConfig.initialsText : sizeConfig.initialsTextNoLabel
            }`}
          >
            {initials || <UserRound className="h-1/2 w-1/2" />}
          </div>
        )}
      </div>

      {showLabel && (
        <div
          className={`pointer-events-none absolute z-[5] flex items-center justify-center rounded-full shadow-xs backdrop-blur-[2px] ${sizeConfig.pillPosition} ${pillClasses}`}
        >
          <FittedCardLabel
            text={displayName}
            lang={resolvedLang}
            baseFontPx={sizeConfig.baseFontPx}
            minFontPx={sizeConfig.minFontPx}
            maxHeightPx={sizeConfig.labelHeightPx}
            lineHeight={sizeConfig.lineHeight}
            className={sizeConfig.nameWeight}
          />
        </div>
      )}
    </div>
  );
});
