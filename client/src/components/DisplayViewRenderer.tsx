import {
  buildChronologyTimeline,
  buildSingleClientTimeline,
  computeBalancedPeoplePerRow,
  computeTvSlotSplitLayout,
  isProjectedNoteSymbol,
  resolveDisplayIntlLocale,
  resolveLocalizedSymbolLabel,
  selectFocusSlot,
  selectLunchRoomWindow,
  type DisplayRenderPayload,
  type ProjectedCard,
  type ProjectedSlot,
  type ProjectedSymbol,
} from '@plan-e/shared';
import {
  ArrowRight,
  Award,
  CalendarClock,
  Check,
  Clock,
  CloudRain,
  Coffee,
  Pin,
  Sparkles,
  StickyNote,
  UserRound,
  Users,
  WifiOff,
} from 'lucide-react';
import { type ReactNode, useMemo, useRef } from 'react';
import { createDisplayTranslator } from '../i18n/displayLocales';
import { AdaptiveGroupCollection } from './AdaptiveGroupCollection';
import { AutoFitContainer } from './AutoFitContainer';
import { FittedCardLabel } from './FittedCardLabel';
import { PersonAvatar } from './PersonAvatar';

interface SquareSymbolCardProps {
  imageUrl?: string;
  imageAlt?: string;
  label?: string;
  showLabel?: boolean;
  lang: string;
  cardClass: string;
  baseFontPx: number;
  minFontPx?: number;
  labelHeightPx: number;
  borderClass?: string;
  labelClass?: string;
  imageFrameClass?: string;
  topRow?: ReactNode;
}

function toDoubleWidthCardClass(cardClass: string): string {
  const widthMap: Record<string, string> = {
    'w-18': 'w-36',
    'w-20': 'w-40',
    'w-22': 'w-44',
    'w-24': 'w-48',
    'w-26': 'w-52',
    'w-28': 'w-56',
    'w-32': 'w-64',
    'w-36': 'w-72',
    'w-40': 'w-80',
    'w-44': 'w-88',
    'w-48': 'w-96',
    'w-52': 'w-[26rem]',
    'w-56': 'w-[28rem]',
  };
  return cardClass
    .split(/\s+/)
    .map((token) => widthMap[token] ?? token)
    .join(' ');
}

interface DisplayNoteCardProps {
  text: string;
  lang: string;
  cardClass: string;
  baseFontPx: number;
  minFontPx?: number;
  labelHeightPx: number;
  borderClass?: string;
  labelClass?: string;
  topRow?: ReactNode;
}

/**
 * Renders an ad-hoc text-only note card as a 2x-width rectangular card
 * (`aspect-[2/1]`, matching the height of a square symbol card) with
 * auto-fitted typography inside.
 */
function DisplayNoteCard({
  text,
  lang,
  cardClass,
  baseFontPx,
  minFontPx = 9.5,
  labelHeightPx,
  borderClass = 'border-[1.5px] border-[#E4C796] bg-[#FFF9EC] shadow-[0_2px_0_#DFC798]',
  labelClass = 'font-bold text-[#23201B]',
  topRow,
}: DisplayNoteCardProps) {
  const doubleWidthClass = toDoubleWidthCardClass(cardClass);
  const noteMaxHeightPx = Math.max(Math.round(labelHeightPx * 1.9), 42);

  return (
    <div
      className={`flex aspect-[2/1] max-w-full min-w-0 shrink flex-col items-center justify-center overflow-hidden rounded-[12px] px-3 py-2 text-center ${doubleWidthClass} ${borderClass}`}
    >
      {topRow ? (
        <div className="mb-1 flex w-full shrink-0 items-center justify-between gap-1">
          {topRow}
        </div>
      ) : (
        <span className="mb-0.5 inline-flex shrink-0 items-center justify-center text-[#B86D0B]">
          <StickyNote className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      )}
      <div className="flex min-h-0 w-full flex-1 items-center justify-center">
        <FittedCardLabel
          text={text}
          lang={lang}
          baseFontPx={baseFontPx + 1}
          minFontPx={minFontPx}
          maxHeightPx={noteMaxHeightPx}
          maxLines={3}
          className={labelClass}
        />
      </div>
    </div>
  );
}

function SquareSymbolCard({
  imageUrl,
  imageAlt,
  label,
  showLabel = true,
  lang,
  cardClass,
  baseFontPx,
  minFontPx = 9,
  labelHeightPx,
  borderClass = 'border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] shadow-[0_2px_0_#D4C8B3]',
  labelClass = 'font-bold text-[#23201B]',
  imageFrameClass = 'rounded-[8px] bg-[#FFFFFF]',
  topRow,
}: SquareSymbolCardProps) {
  const shouldShowLabel = Boolean(label) && (showLabel || !imageUrl);
  const alignmentClass =
    imageUrl && (shouldShowLabel || topRow) ? 'justify-between' : 'justify-center';

  return (
    <div
      title={!shouldShowLabel ? (label ?? imageAlt ?? undefined) : undefined}
      className={`flex aspect-square flex-col items-center ${alignmentClass} overflow-hidden rounded-[12px] text-center ${cardClass} ${borderClass}`}
    >
      {topRow && (
        <div className="flex w-full shrink-0 items-center justify-between gap-1">
          {topRow}
        </div>
      )}
      {imageUrl && (
        <div className="flex min-h-0 w-full flex-1 items-center justify-center">
          <div
            className={`aspect-square h-full max-h-full max-w-full overflow-hidden ${imageFrameClass}`}
          >
            <img
              src={imageUrl}
              alt={imageAlt ?? label ?? ''}
              draggable={false}
              className="pointer-events-none h-full w-full select-none object-contain"
            />
          </div>
        </div>
      )}
      {shouldShowLabel && label && (
        <FittedCardLabel
          text={label}
          lang={lang}
          baseFontPx={baseFontPx}
          minFontPx={minFontPx}
          maxHeightPx={labelHeightPx}
          className={labelClass}
        />
      )}
    </div>
  );
}

/**
 * Muted Low-Glare 7-Weekday Display Banner Palette (Phase 4.9 §2.2).
 * Maintains >= 7:1 contrast with #FFFDF8 text on 24/7 wall TVs & tablets.
 */
const WEEKDAY_PALETTE: Record<number, { bg: string; lip: string; pill: string }> = {
  1: { bg: '#24557A', lip: '#1B405D', pill: '#336991' }, // Montag
  2: { bg: '#2B6A58', lip: '#205143', pill: '#397E6A' }, // Dienstag
  3: { bg: '#B06A22', lip: '#8B5218', pill: '#C47B30' }, // Mittwoch
  4: { bg: '#63487C', lip: '#4B365F', pill: '#775A93' }, // Donnerstag
  5: { bg: '#9E443B', lip: '#7B332C', pill: '#B5554B' }, // Freitag
  6: { bg: '#2A6D75', lip: '#1F545A', pill: '#38828B' }, // Samstag
  0: { bg: '#7A5E42', lip: '#5E4731', pill: '#917253' }, // Sonntag
};

const DEFAULT_TILE_BORDER =
  'border-[1.5px] border-[#D9CEBC] bg-[#FFFFFF] shadow-[0_2px_0_#D4C8B3]';
const DEFAULT_NOTE_BORDER =
  'border-[1.5px] border-[#E4C796] bg-[#FFF9EC] shadow-[0_2px_0_#DFC798]';
const SPECIAL_TILE_BORDER =
  'border-[1.5px] border-[#EBC27A] bg-[#FFFFFF] shadow-[0_2px_0_#DFC798]';
const ALT_TILE_BORDER =
  'border-[1.5px] border-[#DFC798] bg-[#FFFDF8] shadow-[0_2px_0_#DFC798]';

function getSlotTimeState(
  startTime: string | null,
  endTime: string | null,
  now: Date
): 'past' | 'now' | 'upcoming' {
  if (!startTime) return 'upcoming';
  const [sh, sm] = startTime.split(':').map(Number);
  const startMins = sh * 60 + sm;
  const endMins = endTime
    ? endTime
        .split(':')
        .map(Number)
        .reduce((h, m) => h * 60 + m)
    : startMins + 60;
  const nowMins = now.getHours() * 60 + now.getMinutes();

  if (nowMins >= startMins && nowMins < endMins) return 'now';
  if (nowMins >= endMins) return 'past';
  return 'upcoming';
}

export interface DisplayViewRendererProps {
  payload: DisplayRenderPayload | null;
  fallbackDisplayId?: string;
  effectiveNow: Date;
  wsConnected: boolean;
  simulatedTimeLabel?: string | null;
  isPreview?: boolean;
}

export function DisplayViewRenderer({
  payload,
  fallbackDisplayId = 'disp-1',
  effectiveNow,
  wsConnected,
  simulatedTimeLabel = null,
  isPreview = false,
}: DisplayViewRendererProps) {
  const displayLang = payload?.display.language ?? 'de';
  const showCardLabels =
    payload?.mode === 'structured'
      ? (payload.view.config.showCardLabels ?? true)
      : (payload?.display.viewConfig.showCardLabels ?? true);
  const dt = useMemo(() => createDisplayTranslator(displayLang), [displayLang]);
  const intlLocale = useMemo(() => resolveDisplayIntlLocale(displayLang), [displayLang]);
  const nowMins = effectiveNow.getHours() * 60 + effectiveNow.getMinutes();

  const weekdayTheme = WEEKDAY_PALETTE[effectiveNow.getDay()] ?? WEEKDAY_PALETTE[1];
  const formattedDate = useMemo(
    () =>
      new Intl.DateTimeFormat(intlLocale, {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }).format(effectiveNow),
    [effectiveNow, intlLocale]
  );

  const formattedClock = useMemo(
    () =>
      new Intl.DateTimeFormat(intlLocale, {
        hour: '2-digit',
        minute: '2-digit',
      }).format(effectiveNow),
    [effectiveNow, intlLocale]
  );

  const symLabel = (symRef: ProjectedSymbol) => {
    if (isProjectedNoteSymbol(symRef)) {
      return symRef.noteText ?? '';
    }
    if (!symRef.symbol) {
      return symRef.customLabel ?? '';
    }
    return resolveLocalizedSymbolLabel(symRef.symbol, displayLang, symRef.customLabel);
  };

  const renderProjectedSymbolTile = (
    symRef: ProjectedSymbol,
    key: string,
    config: {
      cardClass: string;
      baseFontPx: number;
      minFontPx?: number;
      labelHeightPx: number;
      borderClass?: string;
      noteBorderClass?: string;
      labelClass?: string;
      imageFrameClass?: string;
      topRow?: ReactNode;
    }
  ) => {
    const label = symLabel(symRef);
    if (isProjectedNoteSymbol(symRef)) {
      return (
        <DisplayNoteCard
          key={key}
          text={label}
          lang={displayLang}
          cardClass={config.cardClass}
          baseFontPx={config.baseFontPx}
          minFontPx={config.minFontPx}
          labelHeightPx={config.labelHeightPx}
          borderClass={config.noteBorderClass ?? DEFAULT_NOTE_BORDER}
          labelClass={config.labelClass ?? 'font-bold text-[#23201B]'}
          topRow={config.topRow}
        />
      );
    }
    return (
      <SquareSymbolCard
        key={key}
        imageUrl={symRef.symbol?.imageUrl}
        label={label}
        showLabel={showCardLabels}
        lang={displayLang}
        cardClass={config.cardClass}
        baseFontPx={config.baseFontPx}
        minFontPx={config.minFontPx}
        labelHeightPx={config.labelHeightPx}
        borderClass={config.borderClass ?? DEFAULT_TILE_BORDER}
        labelClass={config.labelClass ?? 'font-bold text-[#23201B]'}
        imageFrameClass={config.imageFrameClass ?? 'rounded-[8px] bg-[#FFFFFF]'}
        topRow={config.topRow}
      />
    );
  };

  const isFocusView =
    payload?.mode === 'structured' && payload.view.viewType === 'current_item_focus';

  const isSingleClientView =
    payload?.mode === 'structured' &&
    !isFocusView &&
    (payload.view.viewType === 'single_client' ||
      payload.view.config.layoutMode === 'tablet_portrait');

  const isLunchRoomTvView =
    payload?.mode === 'structured' &&
    !isFocusView &&
    !isSingleClientView &&
    (payload.view.config.layoutMode === 'tv_landscape' ||
      payload.view.config.chronologyWindowMode === 'current_and_next');

  const hasPlanInfoContent = (s: ProjectedSlot) =>
    s.cards.some(
      (c) => c.symbols.length > 0 || Boolean(c.label?.trim()) || c.clients.length > 0
    );

  const renderActivityOrAppointmentCard = (
    card: ProjectedCard,
    options: {
      compact?: boolean;
      tvLayout?: boolean;
      focusLayout?: boolean;
      tabletLayout?: boolean;
      shrunk?: boolean;
      adaptiveScale?: boolean;
      singleCard?: boolean;
      cardCount?: number;
      hideAppointmentHeader?: boolean;
      isSecondary?: boolean;
    } = {}
  ) => {
    const compact = Boolean(options.compact);
    const tvLayout = Boolean(options.tvLayout);
    const focusLayout = Boolean(options.focusLayout);
    const tabletLayout = Boolean(options.tabletLayout);
    const shrunk = Boolean(options.shrunk);
    const adaptiveScale = Boolean(options.adaptiveScale);
    const singleCard = Boolean(options.singleCard);
    const cardCount = options.cardCount ?? 1;
    const isDenseTv = !adaptiveScale && tvLayout && cardCount >= 4;
    const isVeryDenseTv = !adaptiveScale && tvLayout && cardCount >= 6;
    const hideAppointmentHeader = Boolean(options.hideAppointmentHeader);
    const isSecondary = Boolean(options.isSecondary);
    const isSpecial = Boolean(card.isSpecialAppointment);
    const primaryRef = card.symbols.find((s) => s.role === 'primary');
    const altRef = card.symbols.find((s) => s.role === 'alternative');
    const hasAltPair = Boolean(primaryRef && altRef && !isSpecial);

    const avatarSize: 'sm' | 'md' | 'lg' = adaptiveScale
      ? 'lg'
      : tabletLayout
        ? shrunk
          ? 'sm'
          : 'md'
        : tvLayout
          ? singleCard && !compact
            ? 'md'
            : 'sm'
          : focusLayout
            ? singleCard
              ? 'lg'
              : 'md'
            : compact
              ? 'sm'
              : singleCard
                ? 'lg'
                : 'md';

    const altTileConfig = adaptiveScale
      ? {
          cardClass: 'w-36 shrink-0 rounded-[12px] p-2 gap-1',
          baseFontPx: 16,
          minFontPx: 10.5,
          labelHeightPx: 30,
          imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
        }
      : tabletLayout
        ? shrunk
          ? {
              cardClass: 'w-22 shrink-0 rounded-[12px] p-1.5 gap-0.5',
              baseFontPx: 12,
              minFontPx: 8.5,
              labelHeightPx: 22,
              imageFrameClass: 'rounded-[7px] bg-[#FFFFFF]',
            }
          : {
              cardClass: 'w-28 shrink-0 rounded-[12px] p-2 gap-1',
              baseFontPx: 14,
              minFontPx: 9.5,
              labelHeightPx: 26,
              imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
            }
        : focusLayout
          ? {
              cardClass: 'w-36 min-w-0 shrink rounded-[12px] p-2.5 gap-1.5',
              baseFontPx: 17,
              minFontPx: 11,
              labelHeightPx: 34,
              imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
            }
          : tvLayout
            ? isVeryDenseTv
              ? {
                  cardClass: 'w-18 min-w-0 max-w-full shrink rounded-[12px] p-1 gap-0.5',
                  baseFontPx: 11,
                  minFontPx: 8.5,
                  labelHeightPx: 20,
                  imageFrameClass: 'rounded-[6px] bg-[#FFFFFF]',
                }
              : isDenseTv
                ? {
                    cardClass: 'w-20 min-w-0 max-w-full shrink rounded-[12px] p-1.5 gap-0.5',
                    baseFontPx: 12,
                    minFontPx: 8.5,
                    labelHeightPx: 22,
                    imageFrameClass: 'rounded-[6px] bg-[#FFFFFF]',
                  }
                : compact
                  ? {
                      cardClass: 'w-22 min-w-0 max-w-full shrink rounded-[12px] p-1.5 gap-1',
                      baseFontPx: 12.5,
                      minFontPx: 9,
                      labelHeightPx: 24,
                      imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
                    }
                  : {
                      cardClass: 'w-24 min-w-0 max-w-full shrink rounded-[12px] p-1.5 gap-1',
                      baseFontPx: 13,
                      minFontPx: 9,
                      labelHeightPx: 24,
                      imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
                    }
            : compact
              ? {
                  cardClass: 'w-26 min-w-0 shrink rounded-[12px] p-2 gap-1',
                  baseFontPx: 13,
                  minFontPx: 9.5,
                  labelHeightPx: 26,
                  imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
                }
              : {
                  cardClass: 'w-32 min-w-0 shrink rounded-[12px] p-2 gap-1',
                  baseFontPx: 15,
                  minFontPx: 10,
                  labelHeightPx: 28,
                  imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
                };

    const singleTileConfig = adaptiveScale
      ? {
          cardClass: 'w-36 shrink-0 rounded-[12px] p-2 gap-1',
          baseFontPx: 16,
          minFontPx: 10.5,
          labelHeightPx: 30,
          imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
        }
      : tabletLayout
        ? shrunk
          ? {
              cardClass: 'w-24 shrink-0 rounded-[12px] p-1.5 gap-1',
              baseFontPx: 13,
              minFontPx: 9,
              labelHeightPx: 24,
              imageFrameClass: 'rounded-[7px] bg-[#FFFFFF]',
            }
          : {
              cardClass: 'w-32 shrink-0 rounded-[12px] p-2 gap-1',
              baseFontPx: 15,
              minFontPx: 10,
              labelHeightPx: 28,
              imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
            }
        : focusLayout
          ? {
              cardClass: 'w-44 rounded-[12px] p-3 gap-1.5',
              baseFontPx: 20,
              minFontPx: 12,
              labelHeightPx: 40,
              imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
            }
          : tvLayout
            ? isVeryDenseTv
              ? {
                  cardClass: 'w-20 min-w-0 max-w-full shrink rounded-[12px] p-1 gap-0.5',
                  baseFontPx: 11,
                  minFontPx: 8.5,
                  labelHeightPx: 20,
                  imageFrameClass: 'rounded-[6px] bg-[#FFFFFF]',
                }
              : isDenseTv
                ? {
                    cardClass: 'w-24 min-w-0 max-w-full shrink rounded-[12px] p-1.5 gap-1',
                    baseFontPx: 12,
                    minFontPx: 9,
                    labelHeightPx: 22,
                    imageFrameClass: 'rounded-[6px] bg-[#FFFFFF]',
                  }
                : compact
                  ? {
                      cardClass: 'w-24 min-w-0 max-w-full shrink rounded-[12px] p-1.5 gap-1',
                      baseFontPx: 13,
                      minFontPx: 9,
                      labelHeightPx: 24,
                      imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
                    }
                  : {
                      cardClass: 'w-28 min-w-0 max-w-full shrink rounded-[12px] p-2 gap-1',
                      baseFontPx: 14,
                      minFontPx: 9.5,
                      labelHeightPx: 26,
                      imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
                    }
            : compact
              ? {
                  cardClass: 'w-28 rounded-[12px] p-2 gap-1',
                  baseFontPx: 14,
                  minFontPx: 9.5,
                  labelHeightPx: 26,
                  imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
                }
              : {
                  cardClass: 'w-36 rounded-[12px] p-2.5 gap-1.5',
                  baseFontPx: 16,
                  minFontPx: 10.5,
                  labelHeightPx: 32,
                  imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
                };

    const cardPadding = adaptiveScale
      ? 'p-4'
      : tabletLayout
        ? shrunk
          ? 'p-2.5'
          : 'p-4'
        : tvLayout
          ? isVeryDenseTv
            ? 'p-1.5'
            : isDenseTv
              ? 'p-2'
              : 'p-2.5 sm:p-3'
          : compact
            ? 'p-3.5'
            : focusLayout
              ? 'p-5 sm:p-6'
              : 'p-4 sm:p-5';

    const cardGap = adaptiveScale
      ? 'gap-3.5'
      : tabletLayout
        ? shrunk
          ? 'gap-3'
          : 'gap-4'
        : tvLayout
          ? isVeryDenseTv
            ? 'gap-1.5'
            : isDenseTv
              ? 'gap-2'
              : 'gap-2.5 sm:gap-3'
          : 'gap-3';

    const apptTileConfig =
      avatarSize === 'sm'
        ? {
            cardClass: 'w-22 max-w-full min-w-0 rounded-[12px] p-1.5 gap-0.5',
            baseFontPx: 11,
            minFontPx: 8.5,
            labelHeightPx: 22,
          }
        : avatarSize === 'md'
          ? {
              cardClass: 'w-28 max-w-full min-w-0 rounded-[12px] p-1.5 gap-1',
              baseFontPx: 12,
              minFontPx: 9,
              labelHeightPx: 24,
            }
          : {
              cardClass: 'w-36 max-w-full min-w-0 rounded-[12px] p-2 gap-1',
              baseFontPx: 14,
              minFontPx: 9.5,
              labelHeightPx: 28,
            };

    const activitySymbolsNode =
      hasAltPair && primaryRef && altRef ? (
        <div
          className={`flex items-center justify-center ${
            adaptiveScale || tabletLayout
              ? shrunk
                ? 'flex-nowrap gap-1.5'
                : 'flex-nowrap gap-2'
              : `max-w-full min-w-0 flex-wrap ${
                  isVeryDenseTv ? 'gap-1' : isDenseTv ? 'gap-1.5' : 'gap-2'
                }`
          }`}
        >
          {renderProjectedSymbolTile(primaryRef, 'primary', {
            cardClass: altTileConfig.cardClass,
            baseFontPx: altTileConfig.baseFontPx,
            minFontPx: altTileConfig.minFontPx,
            labelHeightPx: altTileConfig.labelHeightPx,
            borderClass: DEFAULT_TILE_BORDER,
            noteBorderClass: DEFAULT_NOTE_BORDER,
            labelClass: 'font-bold text-[#23201B]',
            imageFrameClass: altTileConfig.imageFrameClass,
          })}

          <div
            title={dt('alternativeBadge')}
            aria-label={dt('alternativeBadge')}
            className={`flex shrink-0 items-center justify-center rounded-full border border-[#D4C8B3] bg-[#EAE2D3] text-[#575046] ${
              adaptiveScale
                ? 'h-9 w-9'
                : tabletLayout
                  ? shrunk
                    ? 'h-6 w-6'
                    : 'h-7 w-7'
                  : focusLayout
                    ? 'h-10 w-10'
                    : isVeryDenseTv
                      ? 'h-5 w-5'
                      : isDenseTv
                        ? 'h-6 w-6'
                        : tvLayout || compact
                          ? 'h-7 w-7'
                          : 'h-8 w-8'
            }`}
          >
            <CloudRain
              className={
                adaptiveScale || focusLayout
                  ? 'h-5 w-5'
                  : tabletLayout
                    ? shrunk
                      ? 'h-3.5 w-3.5'
                      : 'h-4 w-4'
                    : isVeryDenseTv
                      ? 'h-3 w-3'
                      : isDenseTv
                        ? 'h-3.5 w-3.5'
                        : 'h-4 w-4'
              }
            />
          </div>

          {renderProjectedSymbolTile(altRef, 'alternative', {
            cardClass: altTileConfig.cardClass,
            baseFontPx: altTileConfig.baseFontPx,
            minFontPx: altTileConfig.minFontPx,
            labelHeightPx: altTileConfig.labelHeightPx,
            borderClass: ALT_TILE_BORDER,
            noteBorderClass: DEFAULT_NOTE_BORDER,
            labelClass: 'font-bold text-[#23201B]',
            imageFrameClass: altTileConfig.imageFrameClass,
          })}
        </div>
      ) : card.symbols.length > 0 ? (
        <div
          className={`flex items-center justify-center ${
            adaptiveScale || tabletLayout
              ? shrunk
                ? 'flex-nowrap gap-1.5'
                : 'flex-nowrap gap-2.5'
              : `max-w-full min-w-0 flex-wrap ${
                  isVeryDenseTv ? 'gap-1.5' : 'gap-2.5'
                }`
          }`}
        >
          {card.symbols.map((symRef, idx) =>
            renderProjectedSymbolTile(
              symRef,
              `${symRef.symbol?.id ?? 'note'}-${idx}`,
              {
                cardClass: singleTileConfig.cardClass,
                baseFontPx: singleTileConfig.baseFontPx,
                minFontPx: singleTileConfig.minFontPx,
                labelHeightPx: singleTileConfig.labelHeightPx,
                borderClass: isSpecial ? SPECIAL_TILE_BORDER : DEFAULT_TILE_BORDER,
                noteBorderClass: DEFAULT_NOTE_BORDER,
                labelClass: 'font-bold text-[#23201B]',
                imageFrameClass: singleTileConfig.imageFrameClass,
              }
            )
          )}
        </div>
      ) : null;

    const cardLabelNode =
      card.label && (showCardLabels || card.symbols.length === 0) ? (
        <div
          lang={displayLang}
          className={`card-label-hyphen line-clamp-2 max-w-full min-w-0 font-bold text-[#23201B] ${
            adaptiveScale
              ? 'max-w-[360px] text-lg'
              : tabletLayout
                ? shrunk
                  ? 'max-w-[220px] text-sm'
                  : 'max-w-[260px] text-base'
                : isVeryDenseTv
                  ? 'text-xs'
                  : isDenseTv
                    ? 'text-sm'
                    : focusLayout
                      ? 'text-xl'
                      : 'text-base'
          }`}
        >
          {card.label}
        </div>
      ) : null;

    const specialTimeNode =
      isSpecial && !hideAppointmentHeader && card.startTime ? (
        <div className="flex max-w-full min-w-0 items-center justify-center">
          <span
            className={`rounded-[9px] border border-[#EBC27A] bg-[#FFFDF8] font-mono font-semibold text-[#8E5306] tabular-nums ${
              adaptiveScale
                ? 'px-3 py-1 text-base'
                : tabletLayout && shrunk
                  ? 'px-2 py-0.5 text-xs'
                  : isVeryDenseTv
                    ? 'px-2 py-0.5 text-xs'
                    : 'px-2.5 py-1 text-sm'
            }`}
          >
            {card.startTime}
            {card.endTime ? ` – ${card.endTime}` : ''}
          </span>
        </div>
      ) : null;

    const renderClientItem = (
      { person, embeddedAppointments }: ProjectedCard['clients'][number],
      shrinkOff: boolean
    ) => (
      <div
        key={person.id}
        className={`flex flex-col items-center gap-1.5 ${
          shrinkOff ? 'shrink-0' : 'max-w-full min-w-0 [&>*]:max-w-full'
        }`}
      >
        <PersonAvatar
          person={person}
          size={avatarSize}
          lang={displayLang}
          showLabel={showCardLabels}
        />
        {embeddedAppointments.map((appt) => {
          const apptFirstSym = appt.symbols[0];
          const apptLabel =
            appt.label || (apptFirstSym ? symLabel(apptFirstSym) : '');
          return (
            <div
              key={appt.id}
              className="flex max-w-full min-w-0 flex-col items-center gap-1"
            >
              {apptFirstSym && isProjectedNoteSymbol(apptFirstSym) ? (
                <DisplayNoteCard
                  text={apptLabel || symLabel(apptFirstSym)}
                  lang={displayLang}
                  cardClass={apptTileConfig.cardClass}
                  baseFontPx={apptTileConfig.baseFontPx}
                  minFontPx={apptTileConfig.minFontPx}
                  labelHeightPx={apptTileConfig.labelHeightPx}
                  borderClass={DEFAULT_NOTE_BORDER}
                  labelClass="font-bold text-[#23201B]"
                />
              ) : (
                <SquareSymbolCard
                  imageUrl={apptFirstSym?.symbol?.imageUrl}
                  imageAlt={apptFirstSym ? symLabel(apptFirstSym) : apptLabel}
                  label={apptLabel || undefined}
                  showLabel={showCardLabels}
                  lang={displayLang}
                  cardClass={apptTileConfig.cardClass}
                  baseFontPx={apptTileConfig.baseFontPx}
                  minFontPx={apptTileConfig.minFontPx}
                  labelHeightPx={apptTileConfig.labelHeightPx}
                  borderClass="border-[1.5px] border-[#EBC27A] bg-[#FEF5E4] shadow-[0_2px_0_#DFC798]"
                  labelClass="font-bold text-[#23201B]"
                  imageFrameClass="rounded-[8px] bg-[#FFFFFF]"
                />
              )}
              {appt.startTime && (
                <span
                  className={`rounded-[7px] border border-[#EBC27A] bg-[#FEF5E4] px-2 py-0.5 font-mono font-semibold text-[#8E5306] tabular-nums ${
                    adaptiveScale ? 'text-sm' : 'text-xs'
                  }`}
                >
                  {appt.startTime}
                  {appt.endTime ? `–${appt.endTime}` : ''}
                </span>
              )}
            </div>
          );
        })}
      </div>
    );

    // Client Tablet View: horizontal 3-zone layout (Left: Employees | Middle: Activity | Right: Other Clients),
    // cleanly centered inside the slot card.
    if (tabletLayout) {
      const tilePx = shrunk ? 88 : 112;
      const personGapPx = shrunk ? 6 : 8;
      const tabletStaffCols =
        card.staff.length <= 1
          ? 1
          : hasAltPair && card.clients.length >= 4
            ? 1
            : Math.min(card.staff.length, 2);
      const tabletStaffMaxWidth =
        card.staff.length > tabletStaffCols
          ? tabletStaffCols * tilePx + (tabletStaffCols - 1) * personGapPx
          : undefined;

      const tabletClientCols =
        card.clients.length <= 3
          ? card.clients.length
          : card.clients.length <= 6
            ? Math.ceil(card.clients.length / 2)
            : Math.min(4, Math.ceil(card.clients.length / 2));
      const tabletClientMaxWidth =
        card.clients.length > tabletClientCols
          ? tabletClientCols * tilePx + (tabletClientCols - 1) * personGapPx
          : undefined;

      const hasStaffZone = !isSpecial && card.staff.length > 0;
      const hasActivityZone = Boolean(
        activitySymbolsNode || cardLabelNode || specialTimeNode
      );
      const hasClientsZone = card.clients.length > 0;

      return (
        <div
          key={card.id}
          className={`flex w-full min-w-0 max-w-full flex-nowrap items-center justify-center rounded-[18px] border-[1.5px] text-center ${cardGap} ${cardPadding} ${
            isSpecial
              ? 'border-[#EBC27A] bg-[#FEF5E4]/65'
              : isSecondary
                ? 'border-[#DFD5C3] bg-[#FFFDF8]/90'
                : 'border-[#E2D8C6] bg-[#FAF6EE]/80'
          }`}
        >
          {/* Left: Employees */}
          {hasStaffZone && (
            <div
              className={`flex min-w-0 shrink flex-wrap items-center justify-center ${
                shrunk ? 'gap-1.5' : 'gap-2'
              }`}
              style={
                tabletStaffMaxWidth
                  ? { maxWidth: `${tabletStaffMaxWidth}px` }
                  : undefined
              }
            >
              {card.staff.map((s) => (
                <PersonAvatar
                  key={s.id}
                  person={s}
                  size={avatarSize}
                  lang={displayLang}
                  showLabel={showCardLabels}
                />
              ))}
            </div>
          )}

          {hasStaffZone && (hasActivityZone || hasClientsZone) && (
            <div
              aria-hidden="true"
              className={`w-px shrink-0 self-stretch bg-[#E2D8C6] ${
                shrunk ? 'my-1' : 'my-2'
              }`}
            />
          )}

          {/* Middle: Activity / Appointment Symbol(s) */}
          {hasActivityZone && (
            <div className="flex shrink-0 flex-col items-center justify-center gap-2">
              {activitySymbolsNode}
              {cardLabelNode}
              {specialTimeNode}
            </div>
          )}

          {hasActivityZone && hasClientsZone && (
            <div
              aria-hidden="true"
              className={`w-px shrink-0 self-stretch bg-[#E2D8C6] ${
                shrunk ? 'my-1' : 'my-2'
              }`}
            />
          )}

          {/* Right: Other Clients */}
          {hasClientsZone && (
            <div
              className={`flex min-w-0 shrink flex-wrap items-start justify-center ${
                shrunk ? 'gap-1.5' : 'gap-2'
              }`}
              style={
                tabletClientMaxWidth
                  ? { maxWidth: `${tabletClientMaxWidth}px` }
                  : undefined
              }
            >
              {card.clients.map((cl) => renderClientItem(cl, true))}
            </div>
          )}
        </div>
      );
    }

    // For adaptive-scaled cards, wrap unusually large person lists into symmetric
    // rows so one large group never squeezes neighboring groups horizontally.
    const lgTilePx = 144;
    const lgGapPx = 10;
    const staffPerRow = adaptiveScale
      ? computeBalancedPeoplePerRow(card.staff.length, cardCount)
      : card.staff.length;
    const staffWraps = adaptiveScale && card.staff.length > staffPerRow;
    const staffRowMaxWidth = staffWraps
      ? staffPerRow * lgTilePx + Math.max(0, staffPerRow - 1) * lgGapPx
      : undefined;

    const clientsPerRow = adaptiveScale
      ? computeBalancedPeoplePerRow(card.clients.length, cardCount)
      : card.clients.length;
    const clientsWrap = adaptiveScale && card.clients.length > clientsPerRow;
    const clientRowMaxWidth = clientsWrap
      ? clientsPerRow * lgTilePx + Math.max(0, clientsPerRow - 1) * lgGapPx
      : undefined;

    return (
      <div
        key={card.id}
        className={`flex flex-col items-center rounded-[18px] border-[1.5px] text-center ${cardGap} ${cardPadding} ${
          adaptiveScale
            ? 'w-fit shrink-0'
            : tvLayout
              ? 'w-fit min-w-0 max-w-full shrink grow-0 basis-auto'
              : ''
        } ${
          isSpecial
            ? 'border-[#EBC27A] bg-[#FEF5E4]/65'
            : isSecondary
              ? 'border-[#DFD5C3] bg-[#FFFDF8]/90'
              : 'border-[#E2D8C6] bg-[#FAF6EE]/80'
        }`}
      >
        {/* Row 1: Activity / Appointment Symbol(s) + optional CloudRain + Alt */}
        {activitySymbolsNode}
        {cardLabelNode}

        {/* Row 2: Employees (for normal activities) or Time Badge (for special appointments) */}
        {!isSpecial && card.staff.length > 0 && (
          <div
            className={`flex items-start justify-center ${
              adaptiveScale
                ? staffWraps
                  ? 'flex-wrap gap-2.5'
                  : 'flex-nowrap gap-2.5'
                : `max-w-full min-w-0 flex-wrap [&>*]:max-w-full ${
                    isVeryDenseTv ? 'gap-1' : 'gap-1.5 sm:gap-2'
                  }`
            }`}
            style={staffRowMaxWidth ? { maxWidth: `${staffRowMaxWidth}px` } : undefined}
          >
            {card.staff.map((s) => (
              <PersonAvatar
                key={s.id}
                person={s}
                size={avatarSize}
                lang={displayLang}
                showLabel={showCardLabels}
              />
            ))}
          </div>
        )}

        {specialTimeNode}

        {/* Row 3: Clients (with partial-overlap appointments directly underneath) */}
        {card.clients.length > 0 && (
          <div
            className={`flex items-start justify-center ${
              adaptiveScale
                ? clientsWrap
                  ? 'flex-wrap gap-2.5'
                  : 'flex-nowrap gap-2.5'
                : `max-w-full min-w-0 flex-wrap ${
                    isVeryDenseTv ? 'gap-1' : 'gap-1.5 sm:gap-2'
                  }`
            }`}
            style={clientRowMaxWidth ? { maxWidth: `${clientRowMaxWidth}px` } : undefined}
          >
            {card.clients.map((cl) => renderClientItem(cl, adaptiveScale))}
          </div>
        )}
      </div>
    );
  };

  const renderCardCollection = (
    cardsToRender: ProjectedCard[],
    options: {
      compact?: boolean;
      tvLayout?: boolean;
      focusLayout?: boolean;
      tabletLayout?: boolean;
      shrunk?: boolean;
      fillHeight?: boolean;
      isSecondary?: boolean;
    } = {}
  ) => {
    if (options.tvLayout || options.focusLayout) {
      const fillHeight = Boolean(options.fillHeight);
      const isSecondary = Boolean(options.isSecondary);
      const layoutKey = `${displayLang}:${showCardLabels ? 'labels' : 'nolabels'}:${fillHeight ? 'fill' : 'auto'}:${isSecondary ? 'sec' : 'pri'}:${cardsToRender
        .map(
          (c) =>
            `${c.id}:${c.staff.length}:${c.clients.length}:${c.symbols.length}:${c.clients.reduce(
              (acc, cl) => acc + cl.embeddedAppointments.length,
              0
            )}:${c.label ?? ''}`
        )
        .join(',')}`;

      return (
        <AdaptiveGroupCollection
          fillHeight={fillHeight}
          gapX={112}
          gapY={84}
          minScale={0.2}
          maxScale={
            options.focusLayout
              ? 1.35
              : fillHeight
                ? isSecondary
                  ? 1.05
                  : 1.25
                : 0.9
          }
          comfortScale={0.65}
          autoWrapTargetScale={0.65}
          minHeightFloorPx={options.compact || isSecondary ? 175 : 210}
          layoutKey={layoutKey}
          items={cardsToRender.map((card) => ({
            key: card.id,
            node: renderActivityOrAppointmentCard(card, {
              ...options,
              adaptiveScale: true,
              singleCard: cardsToRender.length === 1,
              cardCount: cardsToRender.length,
            }),
          }))}
        />
      );
    }

    if (options.tabletLayout) {
      return (
        <div
          className={`flex min-w-0 flex-col ${
            options.shrunk ? 'gap-2.5' : 'gap-3'
          }`}
        >
          {cardsToRender.map((card) =>
            renderActivityOrAppointmentCard(card, {
              ...options,
              singleCard: cardsToRender.length === 1,
              cardCount: cardsToRender.length,
            })
          )}
        </div>
      );
    }

    const minColPx = options.compact ? 185 : 220;

    return (
      <div
        className="grid min-w-0 items-stretch gap-3 sm:gap-4"
        style={{
          gridTemplateColumns:
            cardsToRender.length === 1
              ? 'minmax(0, 1fr)'
              : `repeat(${cardsToRender.length}, minmax(${minColPx}px, 1fr))`,
        }}
      >
        {cardsToRender.map((card) =>
          renderActivityOrAppointmentCard(card, {
            ...options,
            singleCard: cardsToRender.length === 1,
            cardCount: cardsToRender.length,
          })
        )}
      </div>
    );
  };

  const renderMealCard = (
    cards: ProjectedCard[],
    compact = false,
    tvLayout = false,
    focusLayout = false,
    fillHeight = false,
    isSecondary = false,
    tabletLayout = false,
    shrunk = false
  ) => {
    const mealCard = cards[0];
    if (!mealCard) return null;
    const extraApptCards = cards.slice(1);
    const anchorRef =
      mealCard.symbols.find((s) => s.role === 'primary') ?? mealCard.symbols[0];
    const foodRefs = mealCard.symbols.filter((s) => s.role === 'food');

    // On TV & Focus views, place the meal card and any overlapping special appointment
    // cards together in AdaptiveGroupCollection so they sit side-by-side first when
    // horizontal space allows and only wrap onto a second row when needed.
    if (extraApptCards.length > 0 && (tvLayout || focusLayout)) {
      const canonicalMealTileConfig = {
        cardClass: 'w-36 shrink-0 rounded-[12px] p-2 gap-1',
        baseFontPx: 16,
        minFontPx: 10.5,
        labelHeightPx: 30,
      };
      const foodWraps = foodRefs.length > 4;
      const foodPerRow = foodWraps ? Math.ceil(foodRefs.length / 2) : foodRefs.length;
      const foodRowMaxWidth = foodWraps
        ? foodPerRow * 144 + Math.max(0, foodPerRow - 1) * 12
        : undefined;

      const mealCardNode = (
        <div
          className={`flex w-fit shrink-0 items-center justify-center gap-3.5 rounded-[18px] border-[1.5px] p-4 ${
            isSecondary
              ? 'border-[#DFD5C3] bg-[#FFFDF8]/90'
              : 'border-[#E7DEC9] bg-[#FAF5EB]'
          }`}
        >
          {anchorRef &&
            renderProjectedSymbolTile(anchorRef, 'meal-anchor', {
              cardClass: canonicalMealTileConfig.cardClass,
              baseFontPx: canonicalMealTileConfig.baseFontPx,
              minFontPx: canonicalMealTileConfig.minFontPx,
              labelHeightPx: canonicalMealTileConfig.labelHeightPx,
              borderClass:
                'border-[1.5px] border-[#EBB96F] bg-[#FFFFFF] shadow-[0_2px_0_#E6BE80]',
              noteBorderClass: DEFAULT_NOTE_BORDER,
              labelClass: 'font-bold text-[#23201B]',
              imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
            })}

          {foodRefs.length > 0 && (
            <>
              <ArrowRight className="h-7 w-7 shrink-0 text-[#CC7B18]" />
              <div
                className={`flex items-center justify-center gap-3 ${
                  foodWraps ? 'flex-wrap' : 'flex-nowrap'
                }`}
                style={
                  foodRowMaxWidth
                    ? { maxWidth: `${foodRowMaxWidth}px` }
                    : undefined
                }
              >
                {foodRefs.map((symRef, idx) =>
                  renderProjectedSymbolTile(
                    symRef,
                    `${symRef.symbol?.id ?? 'note'}-${idx}`,
                    {
                      cardClass: canonicalMealTileConfig.cardClass,
                      baseFontPx: canonicalMealTileConfig.baseFontPx,
                      minFontPx: canonicalMealTileConfig.minFontPx,
                      labelHeightPx: canonicalMealTileConfig.labelHeightPx,
                      borderClass: DEFAULT_TILE_BORDER,
                      noteBorderClass: DEFAULT_NOTE_BORDER,
                      labelClass: 'font-bold text-[#23201B]',
                      imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
                    }
                  )
                )}
              </div>
            </>
          )}
        </div>
      );

      const layoutKey = `meal-mixed:${displayLang}:${showCardLabels ? 'labels' : 'nolabels'}:${fillHeight ? 'fill' : 'auto'}:${isSecondary ? 'sec' : 'pri'}:${mealCard.id}:${foodRefs.length}:${extraApptCards
        .map(
          (c) =>
            `${c.id}:${c.clients.length}:${c.symbols.length}:${c.label ?? ''}`
        )
        .join(',')}`;

      return (
        <AdaptiveGroupCollection
          fillHeight={fillHeight}
          rowAlign="center"
          gapX={112}
          gapY={84}
          minScale={0.2}
          maxScale={
            focusLayout
              ? 1.35
              : fillHeight
                ? isSecondary
                  ? 1.05
                  : 1.25
                : 0.9
          }
          comfortScale={0.65}
          autoWrapTargetScale={0.65}
          minHeightFloorPx={compact || isSecondary ? 175 : 210}
          layoutKey={layoutKey}
          items={[
            { key: `meal-${mealCard.id}`, node: mealCardNode },
            ...extraApptCards.map((card) => ({
              key: card.id,
              node: renderActivityOrAppointmentCard(card, {
                compact,
                tvLayout,
                focusLayout,
                adaptiveScale: true,
                singleCard: false,
                cardCount: cards.length,
                isSecondary,
              }),
            })),
          ]}
        />
      );
    }

    const isTvFitContent = tvLayout && !fillHeight && !compact;
    const isSlim = compact || isTvFitContent;

    const anchorTileConfig = tabletLayout
      ? shrunk
        ? {
            cardClass: 'w-24 rounded-[12px] p-1.5 gap-0.5',
            baseFontPx: 13,
            minFontPx: 9,
            labelHeightPx: 24,
          }
        : {
            cardClass: 'w-36 rounded-[12px] p-2.5 gap-1',
            baseFontPx: 16,
            minFontPx: 10.5,
            labelHeightPx: 32,
          }
      : isTvFitContent
        ? {
            cardClass: 'w-36 rounded-[12px] p-2.5 gap-1',
            baseFontPx: 16,
            minFontPx: 10.5,
            labelHeightPx: 32,
          }
        : compact
          ? {
              cardClass: 'w-32 rounded-[12px] p-2 gap-1',
              baseFontPx: 15,
              minFontPx: 10,
              labelHeightPx: 30,
            }
          : focusLayout
            ? {
                cardClass: 'w-56 rounded-[12px] p-4 gap-2',
                baseFontPx: 24,
                minFontPx: 14,
                labelHeightPx: 48,
              }
            : {
                cardClass: 'w-44 rounded-[12px] p-3 gap-1.5',
                baseFontPx: 19,
                minFontPx: 11.5,
                labelHeightPx: 38,
              };

    const foodTileConfig = tabletLayout
      ? shrunk
        ? {
            cardClass: 'w-22 rounded-[12px] p-1.5 gap-0.5',
            baseFontPx: 12,
            minFontPx: 8.5,
            labelHeightPx: 22,
          }
        : {
            cardClass: 'w-32 rounded-[12px] p-2 gap-1',
            baseFontPx: 14.5,
            minFontPx: 10,
            labelHeightPx: 28,
          }
      : isTvFitContent
        ? {
            cardClass: 'w-32 rounded-[12px] p-2 gap-1',
            baseFontPx: 14.5,
            minFontPx: 10,
            labelHeightPx: 28,
          }
        : compact
          ? {
              cardClass: 'w-28 rounded-[12px] p-2 gap-1',
              baseFontPx: 13.5,
              minFontPx: 9.5,
              labelHeightPx: 26,
            }
          : focusLayout
            ? {
                cardClass: 'w-52 rounded-[12px] p-4 gap-2',
                baseFontPx: 20,
                minFontPx: 12,
                labelHeightPx: 40,
              }
            : {
                cardClass: 'w-40 rounded-[12px] p-3 gap-1.5',
                baseFontPx: 17,
                minFontPx: 10.5,
                labelHeightPx: 34,
              };

    const mealBoxNode = (
      <div
        className={`flex shrink-0 flex-wrap items-center rounded-[18px] border-[1.5px] ${
          tabletLayout && shrunk ? 'gap-2.5' : 'gap-4'
        } ${
          extraApptCards.length > 0 ? 'w-fit max-w-full justify-center' : ''
        } ${
          isSecondary
            ? 'border-[#DFD5C3] bg-[#FFFDF8]/90'
            : 'border-[#E7DEC9] bg-[#FAF5EB]'
        } ${
          tabletLayout
            ? shrunk
              ? 'justify-center p-2.5'
              : 'justify-center p-4'
            : isTvFitContent
              ? 'justify-center p-3.5 sm:p-4'
              : tvLayout || focusLayout
                ? 'justify-center p-5 sm:p-6'
                : isSlim
                  ? 'p-3.5'
                  : 'p-5'
        }`}
      >
        {anchorRef &&
          renderProjectedSymbolTile(anchorRef, 'meal-anchor', {
            cardClass: anchorTileConfig.cardClass,
            baseFontPx: anchorTileConfig.baseFontPx,
            minFontPx: anchorTileConfig.minFontPx,
            labelHeightPx: anchorTileConfig.labelHeightPx,
            borderClass:
              'border-[1.5px] border-[#EBB96F] bg-[#FFFFFF] shadow-[0_2px_0_#E6BE80]',
            noteBorderClass: DEFAULT_NOTE_BORDER,
            labelClass: 'font-bold text-[#23201B]',
            imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
          })}

        {foodRefs.length > 0 && (
          <>
            <ArrowRight
              className={`shrink-0 text-[#CC7B18] ${
                tabletLayout && shrunk
                  ? 'h-5 w-5'
                  : 'hidden h-7 w-7 sm:block'
              }`}
            />
            <div
              className={`flex flex-wrap items-center justify-center ${
                tabletLayout && shrunk ? 'gap-2' : 'gap-3'
              }`}
            >
              {foodRefs.map((symRef, idx) =>
                renderProjectedSymbolTile(
                  symRef,
                  `${symRef.symbol?.id ?? 'note'}-${idx}`,
                  {
                    cardClass: foodTileConfig.cardClass,
                    baseFontPx: foodTileConfig.baseFontPx,
                    minFontPx: foodTileConfig.minFontPx,
                    labelHeightPx: foodTileConfig.labelHeightPx,
                    borderClass: DEFAULT_TILE_BORDER,
                    noteBorderClass: DEFAULT_NOTE_BORDER,
                    labelClass: 'font-bold text-[#23201B]',
                    imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
                  }
                )
              )}
            </div>
          </>
        )}
      </div>
    );

    if (extraApptCards.length > 0) {
      return (
        <div
          className={`flex flex-wrap items-center justify-center ${
            tabletLayout && shrunk ? 'gap-2.5' : 'gap-4'
          }`}
        >
          {mealBoxNode}
          {extraApptCards.map((card) =>
            renderActivityOrAppointmentCard(card, {
              compact,
              tvLayout,
              focusLayout,
              tabletLayout,
              shrunk,
              singleCard: false,
              cardCount: cards.length,
              isSecondary,
            })
          )}
        </div>
      );
    }

    return (
      <div
        className={
          fillHeight && (tvLayout || focusLayout)
            ? 'my-auto space-y-4'
            : 'space-y-4'
        }
      >
        {mealBoxNode}
      </div>
    );
  };

  /**
   * Quiet Nordic Left Sidebar slot renderer for Speisesaal-TV:
   * Stacks Tagesinfo and Plan-Info Dienste cleanly on L0b Quiet Canvas (#F7F2E8)
   * with uppercase section-label eyebrows and crisp laminated tiles.
   */
  const renderQuietSidebarSlot = (
    { slot, cards }: ProjectedSlot,
    index: number
  ) => (
    <section
      key={slot.id}
      className={index > 0 ? 'border-t border-[#E7DEC9] pt-4' : ''}
    >
      {cards.length === 0 ? (
        <div className="text-xs font-medium text-[var(--ink-muted)]">
          {dt('emptySlot')}
        </div>
      ) : (
        <div className="space-y-3.5">
          {cards.map((card) => (
            <div
              key={card.id}
              className="flex flex-col items-center gap-2.5 text-center"
            >
              {card.symbols.map((symRef, idx) =>
                renderProjectedSymbolTile(
                  symRef,
                  `${symRef.symbol?.id ?? 'note'}-${idx}`,
                  {
                    cardClass: 'w-26 rounded-[12px] p-2 gap-1',
                    baseFontPx: 13,
                    minFontPx: 9,
                    labelHeightPx: 26,
                    borderClass: DEFAULT_TILE_BORDER,
                    noteBorderClass: DEFAULT_NOTE_BORDER,
                    labelClass: 'font-bold text-[#23201B]',
                    imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
                  }
                )
              )}

              {card.label && (showCardLabels || card.symbols.length === 0) && (
                <div
                  lang={displayLang}
                  className="card-label-hyphen line-clamp-2 text-sm font-bold text-[#23201B]"
                >
                  {card.label}
                </div>
              )}

              {card.clients.length > 0 && (
                <div className="flex flex-wrap justify-center gap-2">
                  {card.clients.map(({ person }) => (
                    <PersonAvatar
                      key={person.id}
                      person={person}
                      size="sm"
                      lang={displayLang}
                      showLabel={showCardLabels}
                    />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );

  /**
   * Standard / Custom Sections Plan-Info Card (L2 Paper)
   */
  const renderPlanInfoSlot = ({ slot, cards }: ProjectedSlot, compact = false) => (
    <section
      key={slot.id}
      className={`rounded-[18px] border-[1.5px] border-[#D9CEBC] bg-[#FFFDF8] shadow-[0_3px_0_#D4C8B3] ${
        compact ? 'p-4' : 'p-5'
      }`}
    >
      <div className="mb-3 border-b border-[#E7DEC9] pb-2">
        <h2
          className={`font-display font-semibold tracking-[-0.01em] text-[#23201B] ${
            compact ? 'text-lg' : 'text-xl'
          }`}
        >
          {slot.title}
        </h2>
      </div>

      {cards.length === 0 ? (
        <div className="py-2 text-sm font-medium text-[var(--ink-muted)]">
          {dt('emptySlot')}
        </div>
      ) : (
        <div className="space-y-3">
          {cards.map((card) => (
            <div
              key={card.id}
              className={`flex items-center justify-center gap-4 rounded-[14px] border border-[#E7DEC9] bg-[#FAF6EE] text-center ${
                compact ? 'flex-row flex-wrap p-3 sm:gap-5 xl:flex-col xl:gap-3' : 'flex-col gap-3 p-4'
              }`}
            >
              {card.symbols.map((symRef, idx) =>
                renderProjectedSymbolTile(
                  symRef,
                  `${symRef.symbol?.id ?? 'note'}-${idx}`,
                  {
                    cardClass: compact
                      ? 'w-32 rounded-[12px] p-2 gap-1'
                      : 'w-40 rounded-[12px] p-2.5 gap-1.5',
                    baseFontPx: compact ? 14 : 17,
                    minFontPx: compact ? 9.5 : 10.5,
                    labelHeightPx: compact ? 28 : 34,
                    borderClass: DEFAULT_TILE_BORDER,
                    noteBorderClass: DEFAULT_NOTE_BORDER,
                    labelClass: 'font-bold text-[#23201B]',
                    imageFrameClass: 'rounded-[8px] bg-[#FFFFFF]',
                  }
                )
              )}

              {card.label && (showCardLabels || card.symbols.length === 0) && (
                <div
                  lang={displayLang}
                  className="card-label-hyphen line-clamp-2 text-base font-bold text-[#23201B]"
                >
                  {card.label}
                </div>
              )}

              {card.clients.length > 0 && (
                <div className="flex flex-wrap justify-center gap-2.5">
                  {card.clients.map(({ person }) => (
                    <PersonAvatar
                      key={person.id}
                      person={person}
                      size="md"
                      lang={displayLang}
                      showLabel={showCardLabels}
                    />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );

  /**
   * Compact horizontal strip renderer for intrinsically short TV secondary slots
   * (e.g. a meal without extra overlapping appointments, a single personless info
   * card, free time, or an empty slot). Rich slots (activities with people,
   * multi-card slots, special appointments) render their full normal layout instead.
   */
  const renderNextStripPreview = (projSlot: ProjectedSlot) => {
    const { slot, cards, isFreeTime } = projSlot;

    if (isFreeTime) {
      return (
        <div className="inline-flex items-center gap-2.5 rounded-[14px] border border-dashed border-[#CBBFA8] bg-[#FFFDF8]/80 px-4 py-2">
          <Coffee className="h-5 w-5 shrink-0 text-[#575046]" />
          <span className="font-display text-lg font-semibold text-[#23201B]">
            {dt('freeTimeTitle')}
          </span>
        </div>
      );
    }

    if (cards.length === 0) {
      return (
        <span className="text-sm font-medium text-[var(--ink-muted)]">
          {dt('emptySlot')}
        </span>
      );
    }

    if (slot.slotType === 'meal') {
      const mealCard = cards[0];
      const anchorRef =
        mealCard.symbols.find((s) => s.role === 'primary') ?? mealCard.symbols[0];
      const foodRefs = mealCard.symbols.filter((s) => s.role === 'food');

      return (
        <div className="flex flex-wrap items-center justify-end gap-2.5">
          {anchorRef &&
            renderProjectedSymbolTile(anchorRef, 'next-meal-anchor', {
              cardClass: 'w-22 shrink-0 rounded-[12px] p-1.5 gap-0.5',
              baseFontPx: 12,
              minFontPx: 8.5,
              labelHeightPx: 22,
              borderClass:
                'border-[1.5px] border-[#EBB96F] bg-[#FFFFFF] shadow-[0_2px_0_#E6BE80]',
              noteBorderClass: DEFAULT_NOTE_BORDER,
              labelClass: 'font-bold text-[#23201B]',
              imageFrameClass: 'rounded-[7px] bg-[#FFFFFF]',
            })}
          {foodRefs.length > 0 && (
            <>
              <ArrowRight className="h-5 w-5 shrink-0 text-[#BFAF96]" />
              {foodRefs.map((symRef, idx) =>
                renderProjectedSymbolTile(
                  symRef,
                  `next-food-${symRef.symbol?.id ?? 'note'}-${idx}`,
                  {
                    cardClass: 'w-20 shrink-0 rounded-[12px] p-1.5 gap-0.5',
                    baseFontPx: 11.5,
                    minFontPx: 8.5,
                    labelHeightPx: 20,
                    borderClass: DEFAULT_TILE_BORDER,
                    noteBorderClass: DEFAULT_NOTE_BORDER,
                    labelClass: 'font-bold text-[#23201B]',
                    imageFrameClass: 'rounded-[7px] bg-[#FFFFFF]',
                  }
                )
              )}
            </>
          )}
        </div>
      );
    }

    return (
      <div className="flex flex-wrap items-center justify-end gap-2.5">
        {cards.map((card) => {
          const primaryRef = card.symbols.find((s) => s.role === 'primary') ?? card.symbols[0];
          const altRef = card.symbols.find((s) => s.role === 'alternative');
          if (!primaryRef && card.label) {
            return (
              <DisplayNoteCard
                key={card.id}
                text={card.label}
                lang={displayLang}
                cardClass="w-22 shrink-0 rounded-[12px] p-1.5 gap-0.5"
                baseFontPx={12}
                minFontPx={8.5}
                labelHeightPx={22}
              />
            );
          }
          if (!primaryRef) return null;

          const tileNode =
            altRef && !card.isSpecialAppointment ? (
              <div className="flex shrink-0 items-center gap-1.5 rounded-[14px] border border-[#E2D8C6] bg-[#FFFDF8]/90 p-1.5">
                {renderProjectedSymbolTile(primaryRef, `next-p-${card.id}`, {
                  cardClass: 'w-20 shrink-0 rounded-[12px] p-1.5 gap-0.5',
                  baseFontPx: 11.5,
                  minFontPx: 8.5,
                  labelHeightPx: 20,
                  borderClass: DEFAULT_TILE_BORDER,
                  noteBorderClass: DEFAULT_NOTE_BORDER,
                  labelClass: 'font-bold text-[#23201B]',
                  imageFrameClass: 'rounded-[7px] bg-[#FFFFFF]',
                })}
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#D4C8B3] bg-[#EAE2D3] text-[#575046]">
                  <CloudRain className="h-3.5 w-3.5" />
                </span>
                {renderProjectedSymbolTile(altRef, `next-a-${card.id}`, {
                  cardClass: 'w-20 shrink-0 rounded-[12px] p-1.5 gap-0.5',
                  baseFontPx: 11.5,
                  minFontPx: 8.5,
                  labelHeightPx: 20,
                  borderClass: ALT_TILE_BORDER,
                  noteBorderClass: DEFAULT_NOTE_BORDER,
                  labelClass: 'font-bold text-[#23201B]',
                  imageFrameClass: 'rounded-[7px] bg-[#FFFFFF]',
                })}
              </div>
            ) : (
              renderProjectedSymbolTile(primaryRef, `next-s-${card.id}`, {
                cardClass: 'w-22 shrink-0 rounded-[12px] p-1.5 gap-0.5',
                baseFontPx: 12,
                minFontPx: 8.5,
                labelHeightPx: 22,
                borderClass: card.isSpecialAppointment
                  ? SPECIAL_TILE_BORDER
                  : DEFAULT_TILE_BORDER,
                noteBorderClass: DEFAULT_NOTE_BORDER,
                labelClass: 'font-bold text-[#23201B]',
                imageFrameClass: 'rounded-[7px] bg-[#FFFFFF]',
              })
            );

          if (card.label && showCardLabels) {
            return (
              <div key={card.id} className="flex items-center gap-3">
                <span
                  lang={displayLang}
                  className="card-label-hyphen line-clamp-2 max-w-[260px] text-right text-sm font-bold text-[#23201B]"
                >
                  {card.label}
                </span>
                {tileNode}
              </div>
            );
          }

          return <div key={card.id}>{tileNode}</div>;
        })}
      </div>
    );
  };

  const renderBetweenSlotStrip = (appointments: ProjectedCard[]) => (
    <div className="flex min-w-0 shrink-0 flex-wrap items-center justify-center gap-2.5 rounded-[14px] border-[1.5px] border-[#EBC27A] bg-[#FEF5E4] px-4 py-2">
      <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-[0.08em] text-[#8E5306] uppercase">
        <CalendarClock className="h-3.5 w-3.5 text-[#B86D0B]" />
        <span>{dt('betweenAppointmentCallout')}</span>
      </span>
      {appointments.map((appt) => {
        const firstSym = appt.symbols[0];
        return (
          <div
            key={appt.id}
            className="flex items-center gap-2 rounded-[10px] border border-[#EBC27A] bg-[#FFFDF8] px-3 py-1"
          >
            {firstSym?.symbol && (
              <img
                src={firstSym.symbol.imageUrl}
                alt={symLabel(firstSym)}
                className="aspect-square h-7 w-7 rounded-[6px] object-contain"
              />
            )}
            <span className="font-mono text-sm font-semibold text-[#23201B] tabular-nums">
              {appt.startTime}
              {appt.endTime ? `–${appt.endTime}` : ''}
            </span>
            <span className="text-sm font-bold text-[#23201B]">
              {appt.label || (firstSym ? symLabel(firstSym) : '')}
            </span>
            {appt.clients.length > 0 && (
              <div className="flex items-center gap-1 pl-0.5">
                {appt.clients.map(({ person }) => (
                  <span
                    key={person.id}
                    className="rounded-[7px] border border-[#9EC1E8] bg-[#EAF2FB] px-2 py-0.5 text-xs font-bold text-[#184B82]"
                  >
                    {person.name}
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  const renderSlotContent = (
    projSlot: ProjectedSlot,
    options: {
      compact?: boolean;
      tvLayout?: boolean;
      focusLayout?: boolean;
      tabletLayout?: boolean;
      shrunk?: boolean;
      fillHeight?: boolean;
      isSecondary?: boolean;
    } = {}
  ) => {
    const { slot, cards, isFreeTime } = projSlot;
    const isShrunk = Boolean(options.shrunk);

    if (isFreeTime) {
      return (
        <div
          className={`flex items-center rounded-[16px] border-[1.5px] border-dashed border-[#CBBFA8] bg-[#FAF5EB] ${
            isShrunk ? 'gap-3 px-4 py-2.5' : 'gap-4 px-5 py-4'
          } ${
            options.tvLayout || options.focusLayout || options.tabletLayout
              ? 'justify-center text-center'
              : ''
          } ${options.fillHeight ? 'my-auto' : ''}`}
        >
          <div
            className={`flex shrink-0 items-center justify-center rounded-[14px] border border-[#D7CCB7] bg-[#EAE1D1] text-[#575046] ${
              isShrunk ? 'h-10 w-10' : 'h-14 w-14'
            }`}
          >
            <Coffee className={isShrunk ? 'h-5 w-5' : 'h-7 w-7'} />
          </div>
          <div>
            <div
              className={`font-display font-semibold text-[#23201B] ${
                isShrunk ? 'text-lg' : 'text-2xl'
              }`}
            >
              {dt('freeTimeTitle')}
            </div>
            <div
              className={`font-medium text-[#575046] ${
                isShrunk ? 'text-xs' : 'text-sm'
              }`}
            >
              {dt('freeTimeSubtitle')}
            </div>
          </div>
        </div>
      );
    }

    if (cards.length === 0) {
      return (
        <div
          className={`font-medium text-[var(--ink-muted)] ${
            isShrunk ? 'py-1.5 text-sm' : 'py-3 text-base'
          } ${
            options.tvLayout || options.focusLayout || options.tabletLayout
              ? 'text-center'
              : ''
          } ${options.fillHeight ? 'my-auto' : ''}`}
        >
          {dt('emptySlot')}
        </div>
      );
    }

    if (slot.slotType === 'meal') {
      return renderMealCard(
        cards,
        Boolean(options.compact),
        Boolean(options.tvLayout),
        Boolean(options.focusLayout),
        Boolean(options.fillHeight),
        Boolean(options.isSecondary),
        Boolean(options.tabletLayout),
        isShrunk
      );
    }

    const isSinglePersonlessCard =
      cards.length === 1 &&
      !cards[0].isSpecialAppointment &&
      cards[0].staff.length === 0 &&
      cards[0].clients.length === 0;

    if (isSinglePersonlessCard) {
      if (options.focusLayout || options.tvLayout || options.tabletLayout) {
        return renderCardCollection(cards, options);
      }
      return (
        <div className="flex min-w-0 max-w-full justify-start">
          {renderActivityOrAppointmentCard(cards[0], {
            ...options,
            singleCard: true,
            cardCount: 1,
          })}
        </div>
      );
    }

    return renderCardCollection(cards, options);
  };

  const targetClientHeaderPerson =
    payload?.mode === 'structured' &&
    (isSingleClientView || (isFocusView && payload.targetClient))
      ? payload.targetClient
      : null;

  const clientHeaderInitials = useMemo(() => {
    if (!targetClientHeaderPerson) return '';
    return targetClientHeaderPerson.name
      .split(/\s+/)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .slice(0, 2)
      .join('');
  }, [targetClientHeaderPerson]);

  const isViewportFit = isLunchRoomTvView || isFocusView;

  const fitCounterRef = useRef(0);
  const fitKey = useMemo(() => {
    fitCounterRef.current += 1;
    const mode = payload?.mode ?? 'none';
    const displayId = payload?.display.id ?? fallbackDisplayId;
    const viewType = payload?.mode === 'structured' ? payload.view.viewType : 'unplanned';
    const layoutMode =
      payload?.mode === 'structured' ? payload.view.config.layoutMode : 'default';
    const slotCount = payload?.mode === 'structured' ? payload.slots.length : 0;
    const apptCount =
      payload?.mode === 'structured' ? payload.specialAppointments.length : 0;
    return `${fitCounterRef.current}:${mode}:${displayId}:${displayLang}:${showCardLabels ? '1' : '0'}:${viewType}:${layoutMode}:${slotCount}:${apptCount}:${nowMins}`;
  }, [payload, fallbackDisplayId, displayLang, showCardLabels, nowMins]);

  const renderCalmStateCard = (options: {
    icon: ReactNode;
    iconToneClass: string;
    title: string;
    subtitle?: string;
    borderClass?: string;
    showClock?: boolean;
  }) => (
    <div className="flex h-full w-full flex-1 items-center justify-center p-4 sm:p-6">
      <div
        className={`flex w-full max-w-2xl flex-col items-center justify-center rounded-[22px] border-2 bg-[#FFFDF8] px-10 py-12 text-center shadow-[0_4px_0_#D4C8B3] ${
          options.borderClass ?? 'border-[#D9CEBC]'
        }`}
      >
        <div
          className={`mb-5 flex h-20 w-20 items-center justify-center rounded-[20px] border-[1.5px] ${options.iconToneClass}`}
        >
          {options.icon}
        </div>
        <h2 className="font-display text-3xl font-semibold tracking-[-0.015em] text-[#23201B] sm:text-4xl">
          {options.title}
        </h2>
        {options.subtitle && (
          <p className="mt-3 max-w-lg text-lg font-medium leading-relaxed text-[#575046]">
            {options.subtitle}
          </p>
        )}
        {options.showClock && (
          <div className="mt-7 inline-flex items-center gap-2.5 rounded-[14px] border-[1.5px] border-[#D9CEBC] bg-[#FAF5EB] px-6 py-2.5 font-mono text-3xl font-semibold text-[#23201B] tabular-nums">
            <Clock className="h-6 w-6 text-[#7A7164]" />
            <span>{formattedClock}</span>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div
      lang={displayLang}
      className={`bg-magnet-dots flex flex-col overflow-hidden select-none text-[var(--ink-primary)] ${
        isPreview ? 'h-full w-full min-h-0' : 'fixed inset-0 h-dvh w-screen'
      }`}
    >
      {/* Muted Low-Glare 7-Weekday Header Bar */}
      <header
        style={{
          backgroundColor: weekdayTheme.bg,
          borderBottom: `3px solid ${weekdayTheme.lip}`,
        }}
        className={`shrink-0 overflow-hidden text-[#FFFDF8] ${
          isPreview
            ? targetClientHeaderPerson
              ? 'px-3 py-2.5'
              : isViewportFit
                ? 'px-5 py-3'
                : 'px-5 py-3.5'
            : 'display-safe-header pb-3'
        }`}
      >
        <div
          className={`flex w-full flex-wrap items-center justify-between ${
            isPreview && targetClientHeaderPerson
              ? 'gap-x-2 gap-y-1.5'
              : 'gap-x-4 gap-y-2'
          }`}
        >
          {targetClientHeaderPerson ? (
            <div
              className={`flex flex-1 items-center ${
                isPreview
                  ? 'min-w-[160px] gap-2.5'
                  : 'min-w-[200px] gap-3.5'
              }`}
            >
              <div
                className={`shrink-0 overflow-hidden rounded-full border-[#2162A8] bg-[#2162A8] ring-2 ring-[#FFFDF8]/90 ${
                  isPreview
                    ? 'h-10 w-10 border-2'
                    : 'h-14 w-14 border-[3px] sm:h-16 sm:w-16'
                }`}
              >
                {targetClientHeaderPerson.photoUrl ? (
                  <img
                    src={targetClientHeaderPerson.photoUrl}
                    alt={targetClientHeaderPerson.name}
                    draggable={false}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div
                    className={`flex h-full w-full items-center justify-center font-bold text-[#FFFDF8] ${
                      isPreview ? 'text-sm' : 'text-xl'
                    }`}
                  >
                    {clientHeaderInitials || (
                      <UserRound className={isPreview ? 'h-5 w-5' : 'h-7 w-7'} />
                    )}
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <h1
                  className={`font-display truncate font-semibold tracking-[-0.015em] text-[#FFFDF8] ${
                    isPreview ? 'text-base leading-tight' : 'text-2xl sm:text-3xl'
                  }`}
                >
                  {targetClientHeaderPerson.name}
                </h1>
                <div
                  className={`font-medium text-[#FFFDF8]/85 ${
                    isPreview
                      ? 'whitespace-normal text-[11px] leading-snug'
                      : 'truncate text-sm sm:text-base'
                  }`}
                >
                  {formattedDate}
                </div>
              </div>
            </div>
          ) : (
            <div className="min-w-0">
              <h1
                className={`font-display truncate font-semibold tracking-[-0.015em] text-[#FFFDF8] ${
                  isPreview ? 'text-lg sm:text-2xl' : 'text-2xl sm:text-3xl'
                }`}
              >
                {formattedDate}
              </h1>
            </div>
          )}

          <div className="ml-auto flex shrink-0 items-center gap-3">
            {simulatedTimeLabel && !isPreview && (
              <div
                className={`rounded-[9px] border border-[#EBB96F] bg-[#FDF3E3] font-mono font-semibold text-[#8E5306] uppercase tabular-nums ${
                  isPreview ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1 text-xs'
                }`}
              >
                {dt('simulatedTimeBadge', { time: simulatedTimeLabel })}
              </div>
            )}
            {!isPreview && !wsConnected && (
              <div
                title={dt('cachedOfflineHint')}
                style={{ backgroundColor: weekdayTheme.pill }}
                className="inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-xs font-semibold text-[#FFFDF8]"
              >
                <WifiOff className="h-4 w-4" aria-hidden="true" />
              </div>
            )}
            <div
              style={{ backgroundColor: weekdayTheme.pill }}
              className={`inline-flex items-center gap-2 rounded-[12px] font-mono font-semibold text-[#FFFDF8] tabular-nums ${
                isPreview && targetClientHeaderPerson
                  ? 'rounded-[9px] px-2.5 py-1 text-base'
                  : isViewportFit
                    ? 'px-4 py-1.5 text-2xl sm:text-[28px]'
                    : 'px-4 py-2 text-2xl sm:text-3xl'
              }`}
            >
              <span>{formattedClock}</span>
            </div>
          </div>
        </div>
      </header>

      <main
        className={`relative min-h-0 w-full flex-1 overflow-hidden ${
          isPreview ? '' : 'display-safe-main'
        }`}
      >
        <AutoFitContainer
          className={isLunchRoomTvView ? 'p-0' : 'p-4 sm:p-5'}
          fitKey={fitKey}
        >
          {/* WAITING STATE (Unplanned / Loading) */}
          {(!payload || payload.mode === 'unplanned') &&
            renderCalmStateCard({
              icon: <Clock className="h-10 w-10" />,
              iconToneClass: 'border-[#EBB96F] bg-[#FDF3E3] text-[#CC7B18]',
              title: dt('waitingTitle'),
              subtitle: dt('waitingSubtitle'),
              showClock: true,
            })}

          {/* 0. CURRENT / NEXT ITEM FOCUS DETAIL VIEW */}
          {payload?.mode === 'structured' &&
            isFocusView &&
            (() => {
              if (payload.targetClientMissing) {
                return renderCalmStateCard({
                  icon: <Users className="h-10 w-10" />,
                  iconToneClass: 'border-[#9EC1E8] bg-[#EAF2FB] text-[#2162A8]',
                  title: dt('clientMissingTitle'),
                  subtitle: dt('clientMissingSubtitle'),
                });
              }

              if (payload.targetClientAbsent) {
                return renderCalmStateCard({
                  icon: <Coffee className="h-10 w-10" />,
                  iconToneClass: 'border-[#D7CCB7] bg-[#EAE1D1] text-[#575046]',
                  title: dt('clientAbsentTitle'),
                  subtitle: dt('clientAbsentSubtitle', {
                    name: payload.targetClient?.name ?? '',
                  }),
                  showClock: true,
                });
              }

              const chronologySlots = payload.slots.filter(
                (s) => s.slot.section !== 'plan_info'
              );
              const focusResult = selectFocusSlot(
                chronologySlots,
                payload.specialAppointments,
                nowMins,
                payload.view.config.focusSlotId
              );

              if (focusResult.state === 'day_complete' || !focusResult.slot) {
                return renderCalmStateCard({
                  icon: <Sparkles className="h-10 w-10" />,
                  iconToneClass: 'border-[#9DD6B4] bg-[#EBF7EF] text-[#1E824C]',
                  borderClass: 'border-[#9DD6B4]',
                  title: dt('dayCompleteTitle'),
                  subtitle: dt('dayCompleteSubtitle'),
                  showClock: true,
                });
              }

              const focalSlot = focusResult.slot;
              const isNow = focusResult.timeState === 'now';

              return (
                <div className="flex h-full min-h-0 flex-col gap-3.5">
                  {focusResult.calloutAppointments.length > 0 &&
                    renderBetweenSlotStrip(focusResult.calloutAppointments)}

                  <section
                    className={`flex min-h-0 flex-1 flex-col rounded-[22px] border-2 bg-[#FFFDF8] p-5 sm:p-7 ${
                      isNow
                        ? 'border-[#CC7B18] shadow-[0_4px_0_#E6BE80]'
                        : 'border-[#D9CEBC] shadow-[0_4px_0_#D4C8B3]'
                    }`}
                  >
                    <div className="mb-5 flex shrink-0 flex-wrap items-center justify-between gap-4 border-b border-[#E7DEC9] pb-4">
                      <div className="flex min-w-0 flex-wrap items-center gap-3.5">
                        {isNow && (
                          <span className="rounded-[9px] border-[1.5px] border-[#EBB96F] bg-[#FDF3E3] px-3.5 py-1 text-sm font-extrabold tracking-[0.09em] text-[#CC7B18] uppercase">
                            {dt('now')}
                          </span>
                        )}
                        {focusResult.state === 'pinned' && (
                          <span className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#ABA5DE] bg-[#EFEEFA] px-3 py-1 text-xs font-extrabold tracking-[0.06em] text-[#4F4698] uppercase">
                            <Pin className="h-3.5 w-3.5" />
                            {dt('focusPinnedBadge')}
                          </span>
                        )}
                        {focusResult.timeState === 'upcoming' && (
                          <span className="rounded-[9px] border border-[#9EC7D0] bg-[#E6F2F4] px-3 py-1 text-sm font-bold text-[#18505E]">
                            {focusResult.state === 'upcoming' ? `${dt('next')} · ` : ''}
                            {focusResult.minutesUntilStart !== null
                              ? dt('focusStartsInMinutes', {
                                  minutes: focusResult.minutesUntilStart,
                                })
                              : ''}
                          </span>
                        )}
                        {focusResult.timeState === 'past' && (
                          <span className="rounded-[9px] border border-[#D7CCB7] bg-[#EAE1D1] px-3 py-1 text-xs font-bold tracking-[0.08em] text-[#575046] uppercase">
                            {dt('done')}
                          </span>
                        )}
                        <h2 className="font-display text-3xl font-semibold tracking-[-0.015em] text-[#23201B] sm:text-4xl">
                          {focalSlot.slot.title}
                        </h2>
                      </div>

                      {focalSlot.slot.startTime && (
                        <span className="rounded-[12px] border border-[#D9CEBC] bg-[#FAF5EB] px-4 py-1.5 font-mono text-2xl font-semibold text-[#23201B] tabular-nums sm:text-3xl">
                          {focalSlot.slot.startTime}
                          {focalSlot.slot.endTime ? ` – ${focalSlot.slot.endTime}` : ''}
                        </span>
                      )}
                    </div>

                    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                      {renderSlotContent(focalSlot, {
                        focusLayout: true,
                        fillHeight: true,
                      })}
                    </div>
                  </section>

                  {focusResult.nextSlot && (
                    <div className="flex shrink-0 items-center justify-between gap-4 rounded-[16px] border-[1.5px] border-[#DFD5C3] bg-[#FAF5EB]/90 px-5 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="text-[11px] font-bold tracking-[0.09em] text-[var(--ink-muted)] uppercase">
                          {dt('focusNextUp')}
                        </span>
                        {focusResult.nextSlot.slot.startTime && (
                          <span className="font-mono text-sm font-semibold text-[#575046] tabular-nums">
                            {focusResult.nextSlot.slot.startTime}
                          </span>
                        )}
                        <span className="font-display truncate text-lg font-semibold text-[#23201B]">
                          {focusResult.nextSlot.slot.title}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

          {/* 1. SPEISESAAL-TV VIEW (Nordic Fokus-Fluss 16:9: Left Quiet Sidebar + Content-Aware 2-Slot Stage) */}
          {payload?.mode === 'structured' &&
            isLunchRoomTvView &&
            (() => {
              const chronologySlots = payload.slots.filter(
                (s) => s.slot.section !== 'plan_info'
              );
              const planInfoSlots = payload.slots.filter(
                (s) => s.slot.section === 'plan_info' && hasPlanInfoContent(s)
              );
              const tvWindow = selectLunchRoomWindow(
                chronologySlots,
                payload.specialAppointments,
                nowMins
              );

              const tvSplit = computeTvSlotSplitLayout(
                tvWindow.primarySlot,
                tvWindow.secondarySlot
              );
              const primaryFillsHeight = tvSplit.primaryMode === 'fill';
              const bothFillHeight =
                tvSplit.primaryMode === 'fill' && tvSplit.secondaryMode === 'fill';

              return (
                <div className="flex h-full w-full min-h-0 min-w-0">
                  {/* Left Quiet Sidebar (Plain L0b Quiet Canvas #F7F2E8) */}
                  {planInfoSlots.length > 0 && (
                    <aside className="flex w-[21%] min-w-[210px] max-w-[270px] shrink-0 flex-col gap-5 border-r border-[#DED4C2] bg-[var(--bg-quiet)] px-4 py-5">
                      {planInfoSlots.map((slot, idx) =>
                        renderQuietSidebarSlot(slot, idx)
                      )}
                    </aside>
                  )}

                  {/* Right Primary Focus Area (Dotted Canvas #F3EDE2) */}
                  <div className="bg-magnet-dots flex min-h-0 min-w-0 flex-1 flex-col gap-3.5 p-4 sm:p-5">
                    {tvWindow.state === 'day_complete' ? (
                      <>
                        {tvWindow.calloutAppointments.length > 0 &&
                          renderBetweenSlotStrip(tvWindow.calloutAppointments)}
                        {renderCalmStateCard({
                          icon: <Sparkles className="h-10 w-10" />,
                          iconToneClass:
                            'border-[#9DD6B4] bg-[#EBF7EF] text-[#1E824C]',
                          borderClass: 'border-[#9DD6B4]',
                          title: dt('dayCompleteTitle'),
                          subtitle: dt('dayCompleteSubtitle'),
                          showClock: true,
                        })}
                      </>
                    ) : (
                      <>
                        {/* Primary JETZT / ALS NÄCHSTES Zone */}
                        {tvWindow.primarySlot && tvWindow.primaryKind && (
                          <section
                            key={`primary-${tvWindow.primarySlot.slot.id}`}
                            style={
                              bothFillHeight
                                ? { flex: `${tvSplit.primaryFlexGrow} 1 0%` }
                                : undefined
                            }
                            className={`flex min-w-0 flex-col rounded-[22px] border-2 border-[#D9CEBC] bg-[#FFFDF8] shadow-[0_4px_0_#D4C8B3] ${
                              primaryFillsHeight
                                ? `${bothFillHeight ? '' : 'flex-1'} min-h-0 p-4 sm:p-5`
                                : 'shrink-0 p-3.5 sm:p-4'
                            }`}
                          >
                            <div
                              className={`flex min-w-0 shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#E7DEC9] ${
                                primaryFillsHeight ? 'mb-3.5 pb-3' : 'mb-3 pb-2.5'
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <span
                                  className={
                                    tvWindow.primaryKind === 'now'
                                      ? 'shrink-0 rounded-[9px] border-[1.5px] border-[#EBB96F] bg-[#FDF3E3] px-3 py-1 text-xs font-extrabold tracking-[0.09em] text-[#CC7B18] uppercase'
                                      : 'shrink-0 rounded-[9px] border-[1.5px] border-[#9EC7D0] bg-[#E6F2F4] px-3 py-1 text-xs font-extrabold tracking-[0.09em] text-[#216778] uppercase'
                                  }
                                >
                                  {tvWindow.primaryKind === 'now'
                                    ? dt('now')
                                    : dt('next')}
                                </span>
                                <h2 className="font-display truncate text-2xl font-semibold tracking-[-0.015em] text-[#23201B] sm:text-3xl">
                                  {tvWindow.primarySlot.slot.title}
                                </h2>
                              </div>

                              {tvWindow.primarySlot.slot.startTime && (
                                <span className="shrink-0 rounded-[10px] border border-[#D9CEBC] bg-[#FAF5EB] px-3.5 py-1 font-mono text-lg font-semibold text-[#23201B] tabular-nums sm:text-xl">
                                  {tvWindow.primarySlot.slot.startTime}
                                  {tvWindow.primarySlot.slot.endTime
                                    ? ` – ${tvWindow.primarySlot.slot.endTime}`
                                    : ''}
                                </span>
                              )}
                            </div>

                            <div
                              className={
                                primaryFillsHeight
                                  ? 'flex min-h-0 min-w-0 flex-1 flex-col'
                                  : 'flex min-w-0 flex-col'
                              }
                            >
                              {renderSlotContent(tvWindow.primarySlot, {
                                compact: false,
                                tvLayout: true,
                                fillHeight: primaryFillsHeight,
                              })}
                            </div>
                          </section>
                        )}

                        {/* Between-Slot Appointment Strip (tucked between Primary and Secondary) */}
                        {tvWindow.calloutAppointments.length > 0 &&
                          renderBetweenSlotStrip(tvWindow.calloutAppointments)}

                        {/* Secondary ALS NÄCHSTES / DANACH Zone */}
                        {tvWindow.secondarySlot &&
                          tvWindow.secondaryKind &&
                          (tvSplit.secondaryMode === 'fill' ? (
                            <section
                              key={`secondary-${tvWindow.secondarySlot.slot.id}`}
                              style={
                                bothFillHeight
                                  ? { flex: `${tvSplit.secondaryFlexGrow} 1 0%` }
                                  : undefined
                              }
                              className={`flex min-h-0 min-w-0 flex-col rounded-[18px] border-[1.5px] border-[#DFD5C3] bg-[#FAF5EB]/90 p-3.5 sm:p-4 ${
                                bothFillHeight ? '' : 'flex-1'
                              }`}
                            >
                              <div className="mb-3 flex min-w-0 shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#E5DAC6] pb-2.5">
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <span className="shrink-0 rounded-[8px] border border-[#D9CEBC] bg-[#F2EADA] px-2.5 py-0.5 text-[11px] font-extrabold tracking-[0.09em] text-[#665E52] uppercase">
                                    {tvWindow.secondaryKind === 'next'
                                      ? dt('next')
                                      : dt('following')}
                                  </span>
                                  <h3 className="font-display truncate text-xl font-semibold tracking-[-0.01em] text-[#23201B] sm:text-2xl">
                                    {tvWindow.secondarySlot.slot.title}
                                  </h3>
                                </div>

                                {tvWindow.secondarySlot.slot.startTime && (
                                  <span className="shrink-0 rounded-[9px] border border-[#DFD5C3] bg-[#FFFDF8]/85 px-3 py-0.5 font-mono text-base font-semibold text-[#575046] tabular-nums sm:text-lg">
                                    {tvWindow.secondarySlot.slot.startTime}
                                    {tvWindow.secondarySlot.slot.endTime
                                      ? ` – ${tvWindow.secondarySlot.slot.endTime}`
                                      : ''}
                                  </span>
                                )}
                              </div>

                              <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                                {renderSlotContent(tvWindow.secondarySlot, {
                                  compact: false,
                                  tvLayout: true,
                                  fillHeight: true,
                                  isSecondary: true,
                                })}
                              </div>
                            </section>
                          ) : (
                            <section
                              key={`secondary-${tvWindow.secondarySlot.slot.id}`}
                              className="flex shrink-0 items-center justify-between gap-5 rounded-[16px] border-[1.5px] border-[#DFD5C3] bg-[#FAF5EB]/90 px-5 py-3"
                            >
                              <div className="flex min-w-0 shrink-0 flex-col justify-center gap-0.5">
                                <span className="text-[11px] font-bold tracking-[0.09em] text-[var(--ink-muted)] uppercase">
                                  {tvWindow.secondaryKind === 'next'
                                    ? dt('next')
                                    : dt('following')}
                                </span>
                                {tvWindow.secondarySlot.slot.startTime && (
                                  <span className="font-mono text-sm font-semibold text-[#575046] tabular-nums">
                                    {tvWindow.secondarySlot.slot.startTime}
                                    {tvWindow.secondarySlot.slot.endTime
                                      ? ` – ${tvWindow.secondarySlot.slot.endTime}`
                                      : ''}
                                  </span>
                                )}
                                <h3 className="font-display text-xl font-semibold tracking-[-0.01em] text-[#23201B] sm:text-2xl">
                                  {tvWindow.secondarySlot.slot.title}
                                </h3>
                              </div>

                              <div className="flex min-h-0 min-w-0 flex-1 items-center justify-end overflow-hidden">
                                {renderNextStripPreview(tvWindow.secondarySlot)}
                              </div>
                            </section>
                          ))}
                      </>
                    )}
                  </div>
                </div>
              );
            })()}

          {/* 2. KLIENTEN-ZIMMERANSICHT (Portrait Tablet View) */}
          {payload?.mode === 'structured' &&
            isSingleClientView &&
            (() => {
              if (payload.targetClientMissing) {
                return renderCalmStateCard({
                  icon: <Users className="h-10 w-10" />,
                  iconToneClass: 'border-[#9EC1E8] bg-[#EAF2FB] text-[#2162A8]',
                  title: dt('clientMissingTitle'),
                  subtitle: dt('clientMissingSubtitle'),
                });
              }

              if (payload.targetClientAbsent) {
                return renderCalmStateCard({
                  icon: <Coffee className="h-10 w-10" />,
                  iconToneClass: 'border-[#D7CCB7] bg-[#EAE1D1] text-[#575046]',
                  title: dt('clientAbsentTitle'),
                  subtitle: dt('clientAbsentSubtitle', {
                    name: payload.targetClient?.name ?? '',
                  }),
                  showClock: true,
                });
              }

              const chronologySlots = payload.slots.filter(
                (s) => s.slot.section !== 'plan_info'
              );
              const planInfoSlots = payload.slots.filter(
                (s) => s.slot.section === 'plan_info' && hasPlanInfoContent(s)
              );
              const clientTimeline = buildSingleClientTimeline(
                chronologySlots,
                payload.specialAppointments
              );

              return (
                <div className="space-y-5">
                  {/* Compact Quiet Info Strip (#F7F2E8): Tagesinfo + "Dein Dienst" */}
                  {planInfoSlots.length > 0 && (
                    <section className="flex flex-wrap items-start justify-center gap-4 rounded-[18px] border-[1.5px] border-[#DED4C2] bg-[var(--bg-quiet)] px-4 py-3.5">
                      {planInfoSlots.map(({ slot, cards }) => {
                        const isDuty = slot.slotType === 'duty';
                        const firstCard = cards[0];
                        const symRef = firstCard?.symbols[0];
                        const cardLabel =
                          firstCard?.label || (symRef ? symLabel(symRef) : slot.title);

                        const topRowNode = isDuty ? (
                          <span className="mx-auto inline-flex max-w-full items-center gap-1 rounded-[7px] border border-[#8FD0D2] bg-[#E6F5F5] px-2 py-0.5 text-[10.5px] font-extrabold tracking-[0.06em] text-[#0A5C5F] uppercase">
                            <Award className="h-3 w-3 shrink-0 text-[#0F7B7F]" />
                            <span className="truncate">{dt('yourDutyBadge')}</span>
                          </span>
                        ) : (
                          <span className="mx-auto max-w-full truncate text-[10.5px] font-bold tracking-[0.08em] text-[var(--ink-muted)] uppercase">
                            {slot.title}
                          </span>
                        );

                        return (
                          <div key={slot.id} className="flex flex-col items-center gap-1.5">
                            {symRef && isProjectedNoteSymbol(symRef) ? (
                              <DisplayNoteCard
                                text={cardLabel}
                                lang={displayLang}
                                cardClass="w-36 rounded-[12px] p-2.5 gap-1"
                                baseFontPx={14}
                                minFontPx={9.5}
                                labelHeightPx={28}
                                borderClass={DEFAULT_NOTE_BORDER}
                                labelClass="font-bold text-[#23201B]"
                                topRow={topRowNode}
                              />
                            ) : (
                              <SquareSymbolCard
                                imageUrl={symRef?.symbol?.imageUrl}
                                imageAlt={symRef ? symLabel(symRef) : slot.title}
                                label={cardLabel}
                                showLabel={showCardLabels}
                                lang={displayLang}
                                cardClass="w-36 rounded-[12px] p-2.5 gap-1"
                                baseFontPx={14}
                                minFontPx={9.5}
                                labelHeightPx={28}
                                borderClass={
                                  isDuty
                                    ? 'border-[1.5px] border-[#8FD0D2] bg-[#FFFFFF] shadow-[0_2px_0_#A9DADB]'
                                    : DEFAULT_TILE_BORDER
                                }
                                labelClass="font-bold text-[#23201B]"
                                imageFrameClass="rounded-[8px] bg-[#FFFFFF] p-0.5"
                                topRow={topRowNode}
                              />
                            )}
                          </div>
                        );
                      })}
                    </section>
                  )}

                  {/* Personal Full-Day Timeline */}
                  <div className="space-y-4">
                    {clientTimeline.map((item) => {
                      const passedCheckmark = (
                        <div
                          aria-label={dt('done')}
                          title={dt('done')}
                          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-[#14733B] bg-[#1D9A50] text-[#FFFFFF] shadow-[0_3px_0_#14733B] sm:h-16 sm:w-16"
                        >
                          <Check
                            className="h-9 w-9 sm:h-10 sm:w-10"
                            strokeWidth={3.5}
                            aria-hidden="true"
                          />
                        </div>
                      );

                      if (item.kind === 'appointment') {
                        const appt = item.appointment;
                        const apptState = payload.view.config.showNowIndicator
                          ? getSlotTimeState(
                              appt.startTime ?? null,
                              appt.endTime ?? null,
                              effectiveNow
                            )
                          : 'upcoming';
                        const isPast = apptState === 'past';
                        const isNow = apptState === 'now';
                        const firstSym = appt.symbols[0];

                        const apptInner = (
                          <>
                            <div
                              className={`flex flex-wrap items-center justify-between gap-2 border-b ${
                                isPast
                                  ? 'mb-2.5 border-[#E2DDD2] pb-2'
                                  : 'mb-3 border-[#EFE3CB] pb-2.5'
                              }`}
                            >
                              <div className="flex flex-wrap items-center gap-2.5">
                                {isNow && (
                                  <span className="rounded-[9px] border-[1.5px] border-[#EBB96F] bg-[#FDF3E3] px-3 py-1 text-xs font-extrabold tracking-[0.09em] text-[#CC7B18] uppercase">
                                    {dt('now')}
                                  </span>
                                )}
                                {appt.startTime && (
                                  <span
                                    className={`rounded-[9px] border border-[#EBC27A] bg-[#FEF5E4] font-mono font-semibold text-[#8E5306] tabular-nums ${
                                      isPast
                                        ? 'px-2.5 py-0.5 text-sm'
                                        : 'px-3 py-1 text-lg'
                                    }`}
                                  >
                                    {appt.startTime}
                                    {appt.endTime ? ` – ${appt.endTime}` : ''}
                                  </span>
                                )}
                                <h2
                                  className={`font-display font-semibold text-[#23201B] ${
                                    isPast ? 'text-lg sm:text-xl' : 'text-xl'
                                  }`}
                                >
                                  {appt.label ||
                                    (firstSym
                                      ? symLabel(firstSym)
                                      : dt('specialAppointmentBadge'))}
                                </h2>
                              </div>
                              <span
                                className={`inline-flex items-center gap-1 rounded-[9px] border border-[#EBC27A] bg-[#FEF5E4] font-bold tracking-[0.06em] text-[#8E5306] uppercase ${
                                  isPast
                                    ? 'px-2 py-0.5 text-[10px]'
                                    : 'px-2.5 py-1 text-[11px]'
                                }`}
                              >
                                <CalendarClock className="h-3.5 w-3.5 text-[#B86D0B]" />
                                {dt('specialAppointmentBadge')}
                              </span>
                            </div>
                            {renderActivityOrAppointmentCard(
                              { ...appt, isSpecialAppointment: true },
                              {
                                tabletLayout: true,
                                shrunk: isPast,
                                compact: isPast,
                                singleCard: true,
                                hideAppointmentHeader: true,
                              }
                            )}
                          </>
                        );

                        if (isPast) {
                          return (
                            <section
                              key={`client-appt-${appt.id}`}
                              className="flex items-center gap-4 rounded-[18px] border border-[#D5CFC3] bg-[#F5F2EB] p-3.5 shadow-[0_2px_0_#DFD9CD] transition"
                            >
                              {passedCheckmark}
                              <div className="min-w-0 flex-1 grayscale-[90%] opacity-60">
                                {apptInner}
                              </div>
                            </section>
                          );
                        }

                        return (
                          <section
                            key={`client-appt-${appt.id}`}
                            className={`rounded-[18px] bg-[#FFFDF8] p-5 transition ${
                              isNow
                                ? 'border-2 border-[#CC7B18] shadow-[0_4px_0_#E6BE80]'
                                : 'border-[1.5px] border-[#EBC27A] shadow-[0_3px_0_#DFC798]'
                            }`}
                          >
                            {apptInner}
                          </section>
                        );
                      }

                      const { slot } = item.slot;
                      const displayStart = item.displayStartTime;
                      const displayEnd = item.displayEndTime;
                      const timeState = payload.view.config.showNowIndicator
                        ? getSlotTimeState(displayStart, displayEnd, effectiveNow)
                        : 'upcoming';
                      const isPast = timeState === 'past';
                      const isNow = timeState === 'now';

                      const slotInner = (
                        <>
                          <div
                            className={`flex flex-wrap items-center justify-between gap-3 border-b ${
                              isPast
                                ? 'mb-2.5 border-[#E2DDD2] pb-2'
                                : 'mb-4 border-[#E7DEC9] pb-3'
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-3">
                              {isNow && (
                                <span className="rounded-[9px] border-[1.5px] border-[#EBB96F] bg-[#FDF3E3] px-3 py-1 text-xs font-extrabold tracking-[0.09em] text-[#CC7B18] uppercase">
                                  {dt('now')}
                                </span>
                              )}
                              <h2
                                className={`font-display font-semibold tracking-[-0.015em] text-[#23201B] ${
                                  isPast ? 'text-lg sm:text-xl' : 'text-2xl'
                                }`}
                              >
                                {slot.title}
                              </h2>
                            </div>

                            {displayStart && (
                              <span
                                className={`rounded-[10px] border border-[#D9CEBC] bg-[#FAF5EB] font-mono font-semibold text-[#23201B] tabular-nums ${
                                  isPast
                                    ? 'px-2.5 py-0.5 text-sm'
                                    : 'px-3 py-1 text-lg'
                                }`}
                              >
                                {displayStart}
                                {displayEnd ? ` – ${displayEnd}` : ''}
                              </span>
                            )}
                          </div>

                          <div className={isPast ? 'space-y-2.5' : 'space-y-4'}>
                            {renderSlotContent(item.slot, {
                              tabletLayout: true,
                              shrunk: isPast,
                              compact: isPast,
                            })}

                            {item.interiorAppointments.length > 0 && (
                              <div
                                className={`flex flex-wrap items-start justify-center rounded-[16px] border-[1.5px] border-[#EBC27A] bg-[#FEF5E4]/80 ${
                                  isPast ? 'gap-2.5 p-2.5' : 'gap-3 p-3.5'
                                }`}
                              >
                                {item.interiorAppointments.map((appt) => {
                                  const firstSym = appt.symbols[0];
                                  const apptTitle =
                                    appt.label || (firstSym ? symLabel(firstSym) : '');
                                  return (
                                    <div
                                      key={appt.id}
                                      className="flex flex-col items-center gap-1.5"
                                    >
                                      {firstSym && isProjectedNoteSymbol(firstSym) ? (
                                        <DisplayNoteCard
                                          text={apptTitle || symLabel(firstSym)}
                                          lang={displayLang}
                                          cardClass={
                                            isPast
                                              ? 'w-24 rounded-[12px] p-1.5 gap-0.5'
                                              : 'w-32 rounded-[12px] p-2 gap-1'
                                          }
                                          baseFontPx={isPast ? 12.5 : 14}
                                          minFontPx={isPast ? 9 : 9.5}
                                          labelHeightPx={isPast ? 24 : 28}
                                          borderClass={DEFAULT_NOTE_BORDER}
                                          labelClass="font-bold text-[#23201B]"
                                        />
                                      ) : (
                                        <SquareSymbolCard
                                          imageUrl={firstSym?.symbol?.imageUrl}
                                          imageAlt={
                                            firstSym ? symLabel(firstSym) : apptTitle
                                          }
                                          label={apptTitle || undefined}
                                          showLabel={showCardLabels}
                                          lang={displayLang}
                                          cardClass={
                                            isPast
                                              ? 'w-24 rounded-[12px] p-1.5 gap-0.5'
                                              : 'w-32 rounded-[12px] p-2 gap-1'
                                          }
                                          baseFontPx={isPast ? 12.5 : 14}
                                          minFontPx={isPast ? 9 : 9.5}
                                          labelHeightPx={isPast ? 24 : 28}
                                          borderClass={SPECIAL_TILE_BORDER}
                                          labelClass="font-bold text-[#23201B]"
                                          imageFrameClass="rounded-[8px] bg-[#FFFFFF]"
                                        />
                                      )}
                                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                                        {appt.startTime && (
                                          <span className="rounded-[7px] border border-[#EBC27A] bg-[#FFFDF8] px-2 py-0.5 font-mono text-xs font-semibold text-[#23201B] tabular-nums">
                                            {appt.startTime}
                                            {appt.endTime ? `–${appt.endTime}` : ''}
                                          </span>
                                        )}
                                        <span className="inline-flex items-center gap-1 rounded-[7px] border border-[#EBC27A] bg-[#FEF5E4] px-2 py-0.5 text-[10px] font-bold text-[#8E5306] uppercase">
                                          <CalendarClock className="h-3 w-3 text-[#B86D0B]" />
                                          {dt('specialAppointmentBadge')}
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </>
                      );

                      if (isPast) {
                        return (
                          <section
                            key={slot.id}
                            className="flex items-center gap-4 rounded-[18px] border border-[#D5CFC3] bg-[#F5F2EB] p-3.5 shadow-[0_2px_0_#DFD9CD] transition"
                          >
                            {passedCheckmark}
                            <div className="min-w-0 flex-1 grayscale-[90%] opacity-60">
                              {slotInner}
                            </div>
                          </section>
                        );
                      }

                      return (
                        <section
                          key={slot.id}
                          className={`rounded-[20px] bg-[#FFFDF8] p-5 transition ${
                            isNow
                              ? 'border-2 border-[#CC7B18] shadow-[0_4px_0_#E6BE80]'
                              : 'border-[1.5px] border-[#D9CEBC] shadow-[0_3px_0_#D4C8B3]'
                          }`}
                        >
                          {slotInner}
                        </section>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

          {/* 3. STANDARD & CUSTOM SECTIONS VIEW */}
          {payload?.mode === 'structured' &&
            !isFocusView &&
            !isLunchRoomTvView &&
            !isSingleClientView &&
            (() => {
              const chronologySlots = payload.slots.filter(
                (s) => s.slot.section !== 'plan_info'
              );
              const planInfoSlots = payload.slots.filter(
                (s) => s.slot.section === 'plan_info' && hasPlanInfoContent(s)
              );
              const timelineItems = buildChronologyTimeline(
                chronologySlots,
                payload.specialAppointments
              );

              if (timelineItems.length === 0 && planInfoSlots.length === 0) {
                return renderCalmStateCard({
                  icon: <Clock className="h-10 w-10" />,
                  iconToneClass: 'border-[#D7CCB7] bg-[#EAE1D1] text-[#575046]',
                  title: dt('customSectionsEmpty'),
                });
              }

              if (timelineItems.length === 0 && planInfoSlots.length > 0) {
                return (
                  <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {planInfoSlots.map((slot) => renderPlanInfoSlot(slot))}
                  </div>
                );
              }

              return (
                <div
                  className={
                    planInfoSlots.length > 0
                      ? 'grid w-full min-w-0 items-start gap-5 xl:grid-cols-[280px_minmax(0,1fr)]'
                      : 'min-w-0'
                  }
                >
                  {planInfoSlots.length > 0 && (
                    <aside className="space-y-5">
                      {planInfoSlots.map((slot) => renderPlanInfoSlot(slot, true))}
                    </aside>
                  )}

                  <div className="min-w-0 space-y-5">
                    {timelineItems.map((item) => {
                      if (item.kind === 'between_appointment') {
                        const appt = item.appointment;
                        const firstSym = appt.symbols[0];
                        return (
                          <section
                            key={`between-${appt.id}`}
                            className="rounded-[18px] border-[1.5px] border-[#EBC27A] bg-[#FFFDF8] p-5 shadow-[0_3px_0_#DFC798]"
                          >
                            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE3CB] pb-3">
                              <div className="flex items-center gap-3">
                                {appt.startTime && (
                                  <span className="rounded-[10px] border border-[#EBC27A] bg-[#FEF5E4] px-3.5 py-1 font-mono text-xl font-semibold text-[#8E5306] tabular-nums">
                                    {appt.startTime}
                                    {appt.endTime ? ` – ${appt.endTime}` : ''}
                                  </span>
                                )}
                                <h2 className="font-display text-2xl font-semibold text-[#23201B]">
                                  {appt.label ||
                                    (firstSym
                                      ? symLabel(firstSym)
                                      : dt('specialAppointmentBadge'))}
                                </h2>
                              </div>
                              <span className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#EBC27A] bg-[#FEF5E4] px-3 py-1 text-xs font-bold tracking-[0.06em] text-[#8E5306] uppercase">
                                <CalendarClock className="h-3.5 w-3.5 text-[#B86D0B]" />
                                {dt('specialAppointmentBadge')}
                              </span>
                            </div>

                            {renderActivityOrAppointmentCard(
                              {
                                ...appt,
                                isSpecialAppointment: true,
                              },
                              { singleCard: true, hideAppointmentHeader: true }
                            )}
                          </section>
                        );
                      }

                      const { slot } = item.slot;
                      const showNow = payload.view.config.showNowIndicator;
                      const timeState = showNow
                        ? getSlotTimeState(slot.startTime, slot.endTime, effectiveNow)
                        : 'upcoming';

                      const sectionInner = (
                        <>
                          <div
                            className={`mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#E7DEC9] pb-3 ${
                              timeState === 'past' ? 'pr-14 sm:pr-16' : ''
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-3">
                              {timeState === 'now' && (
                                <span className="rounded-[9px] border-[1.5px] border-[#EBB96F] bg-[#FDF3E3] px-3 py-1 text-xs font-extrabold tracking-[0.09em] text-[#CC7B18] uppercase">
                                  {dt('now')}
                                </span>
                              )}
                              <h2 className="font-display text-2xl font-semibold tracking-[-0.015em] text-[#23201B]">
                                {slot.title}
                              </h2>
                            </div>

                            {slot.startTime && (
                              <span className="rounded-[10px] border border-[#D9CEBC] bg-[#FAF5EB] px-3.5 py-1 font-mono text-xl font-semibold text-[#23201B] tabular-nums">
                                {slot.startTime}
                                {slot.endTime ? ` – ${slot.endTime}` : ''}
                              </span>
                            )}
                          </div>

                          {renderSlotContent(item.slot, {
                            tvLayout: payload.view.viewType === 'group_overview',
                            fillHeight: false,
                          })}
                        </>
                      );

                      if (timeState === 'past') {
                        return (
                          <div key={slot.id} className="relative min-w-0">
                            <section className="min-w-0 rounded-[18px] border border-[#DFD5C3] bg-[#FFFDF8] p-5 opacity-55 grayscale transition">
                              {sectionInner}
                            </section>
                            <div
                              aria-label={dt('done')}
                              title={dt('done')}
                              className="pointer-events-none absolute top-3.5 right-4 z-10 flex h-11 w-11 items-center justify-center rounded-full border-2 border-[#14733B] bg-[#1D9A50] text-[#FFFFFF] shadow-[0_2px_0_#14733B] sm:h-12 sm:w-12"
                            >
                              <Check
                                className="h-7 w-7 sm:h-8 sm:w-8"
                                strokeWidth={3.5}
                                aria-hidden="true"
                              />
                            </div>
                          </div>
                        );
                      }

                      return (
                        <section
                          key={slot.id}
                          className={`min-w-0 rounded-[18px] bg-[#FFFDF8] p-5 transition ${
                            timeState === 'now'
                              ? 'border-2 border-[#CC7B18] shadow-[0_4px_0_#E6BE80]'
                              : 'border-[1.5px] border-[#D9CEBC] shadow-[0_3px_0_#D4C8B3]'
                          }`}
                        >
                          {sectionInner}
                        </section>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
        </AutoFitContainer>
      </main>
    </div>
  );
}
