import type { Person, ResolvedPerson } from '@plan-e/shared';
import { Trash2, UserRound } from 'lucide-react';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { FittedCardLabel } from './FittedCardLabel';

export interface PersonAvatarProps {
  person: Person | ResolvedPerson;
  size?: 'sm' | 'md' | 'lg';
  onRemove?: () => void;
  /** @deprecated All tile remove triggers render a Trash2 icon per Phase 4.9 spec. */
  removeIcon?: 'x' | 'trash';
  frameTone?: 'default' | 'teal';
  lang?: string;
  showLabel?: boolean;
}

export const PersonAvatar = memo(function PersonAvatar({
  person,
  size = 'md',
  onRemove,
  removeIcon: _removeIcon,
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
      card: 'h-[92px] w-[92px] rounded-[12px]',
      inner: 'pt-[3px] px-[3px]',
      innerNoLabel: 'p-1',
      circle: 'h-[78px] w-[78px]',
      circleNoLabel: 'h-[80px] w-[80px]',
      portraitBorder: 'border-[3px]',
      initialsText: 'text-lg',
      initialsTextNoLabel: 'text-xl',
      banderolePosition: 'inset-x-0 bottom-0 px-0.5 py-0',
      baseFontPx: 11.5,
      minFontPx: 8.5,
      labelHeightPx: 18,
      lineHeight: 1.1,
      nameWeight: 'font-bold',
    },
    md: {
      card: 'h-28 w-28 rounded-[12px]',
      inner: 'pt-1.5 px-1.5',
      innerNoLabel: 'p-1.5',
      circle: 'h-[84px] w-[84px]',
      circleNoLabel: 'h-[94px] w-[94px]',
      portraitBorder: 'border-4',
      initialsText: 'text-2xl',
      initialsTextNoLabel: 'text-3xl',
      banderolePosition: 'inset-x-0 bottom-0 px-1.5 pt-0.5 pb-[3px]',
      baseFontPx: 12.5,
      minFontPx: 9,
      labelHeightPx: 24,
      lineHeight: 1.16,
      nameWeight: 'font-extrabold',
    },
    lg: {
      card: 'h-36 w-36 rounded-[12px]',
      inner: 'pt-2 px-2',
      innerNoLabel: 'p-2',
      circle: 'h-[110px] w-[110px]',
      circleNoLabel: 'h-[122px] w-[122px]',
      portraitBorder: 'border-4',
      initialsText: 'text-3xl',
      initialsTextNoLabel: 'text-4xl',
      banderolePosition: 'inset-x-0 bottom-0 px-2 pt-1 pb-[4px]',
      baseFontPx: 14.5,
      minFontPx: 10,
      labelHeightPx: 28,
      lineHeight: 1.18,
      nameWeight: 'font-extrabold',
    },
  }[size];

  // Magnettafel laminated PersonTile frames strictly reserved for TEACCH roles:
  // Staff -> Emerald (#187958), Client -> Blue (#2162A8), Due Client -> Teal (#0F7B7F).
  const cardClasses = isPlaceholder
    ? 'border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-quiet)] opacity-85'
    : isStaff
      ? 'border-2 border-[#187958] bg-[#FFFFFF] shadow-[0_2px_0_#9ED4BF]'
      : frameTone === 'teal'
        ? 'border-2 border-[#0F7B7F] bg-[#FFFFFF] shadow-[0_2px_0_#8FD0D2]'
        : 'border-2 border-[#2162A8] bg-[#FFFFFF] shadow-[0_2px_0_#9EC1E8]';

  const portraitClasses = isPlaceholder
    ? `rounded-full ${sizeConfig.portraitBorder} border-[var(--border-strong)] bg-[#A39887] text-[#FFFDF8]`
    : isStaff
      ? `rounded-full ${sizeConfig.portraitBorder} border-[#187958] bg-[#187958] text-[#FFFDF8]`
      : frameTone === 'teal'
        ? `rounded-full ${sizeConfig.portraitBorder} border-[#0F7B7F] bg-[#0F7B7F] text-[#FFFDF8]`
        : `rounded-full ${sizeConfig.portraitBorder} border-[#2162A8] bg-[#2162A8] text-[#FFFDF8]`;

  const banderoleClasses = isPlaceholder
    ? 'bg-[var(--bg-quiet)] border-t-2 border-dashed border-[var(--border-strong)] text-[#575046]'
    : isStaff
      ? 'bg-[#FFFFFF] border-t-2 border-[#187958] text-[#23201B]'
      : frameTone === 'teal'
        ? 'bg-[#FFFFFF] border-t-2 border-[#0F7B7F] text-[#23201B]'
        : 'bg-[#FFFFFF] border-t-2 border-[#2162A8] text-[#23201B]';

  return (
    <div
      title={!showLabel ? displayName : undefined}
      aria-label={!showLabel ? displayName : undefined}
      className={`relative inline-flex shrink-0 text-center ${sizeConfig.card} ${cardClasses}`}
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
          className="absolute -top-2 -right-2 z-20 flex h-6 w-6 cursor-pointer items-center justify-center rounded-[8px] border border-[var(--border-default)] bg-[#FFFDF8]/90 text-[var(--ink-muted)] shadow-[0_1px_2px_rgba(35,32,27,0.08)] transition-colors before:absolute before:-inset-2.5 before:content-[''] hover:border-[var(--sem-danger)] hover:bg-[var(--sem-danger)] hover:text-[#FFFDF8] focus-visible:border-[var(--sem-danger)] focus-visible:bg-[var(--sem-danger)] focus-visible:text-[#FFFDF8] focus-visible:outline-none"
          aria-label={t('common.delete')}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}

      <div
        className={`relative flex h-full w-full justify-center overflow-hidden rounded-[10px] ${
          showLabel
            ? `items-start ${sizeConfig.inner}`
            : `items-center ${sizeConfig.innerNoLabel}`
        }`}
      >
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
            className={`pointer-events-none absolute z-[5] flex items-center justify-center ${sizeConfig.banderolePosition} ${banderoleClasses}`}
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
    </div>
  );
});
