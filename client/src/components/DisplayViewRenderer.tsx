import {
  buildChronologyTimeline,
  buildSingleClientTimeline,
  computeBalancedPeoplePerRow,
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
  CheckCircle2,
  Clock,
  CloudRain,
  Coffee,
  Pin,
  Sparkles,
  StickyNote,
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
  borderClass = 'border-amber-300 bg-amber-50/60',
  labelClass = 'font-black text-slate-900',
  topRow,
}: DisplayNoteCardProps) {
  const doubleWidthClass = toDoubleWidthCardClass(cardClass);
  const noteMaxHeightPx = Math.max(Math.round(labelHeightPx * 1.9), 42);

  return (
    <div
      className={`flex aspect-[2/1] max-w-full min-w-0 shrink flex-col items-center justify-center overflow-hidden border-2 px-3 py-2 text-center shadow-xs ${doubleWidthClass} ${borderClass}`}
    >
      {topRow ? (
        <div className="mb-1 flex w-full shrink-0 items-center justify-between gap-1">
          {topRow}
        </div>
      ) : (
        <span className="mb-0.5 inline-flex shrink-0 items-center justify-center text-amber-700/80">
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
  borderClass = 'border-slate-300 bg-white',
  labelClass = 'font-black text-slate-900',
  imageFrameClass = 'rounded-xl bg-white',
  topRow,
}: SquareSymbolCardProps) {
  const shouldShowLabel = Boolean(label) && (showLabel || !imageUrl);
  const alignmentClass =
    imageUrl && (shouldShowLabel || topRow) ? 'justify-between' : 'justify-center';

  return (
    <div
      title={!shouldShowLabel ? (label ?? imageAlt ?? undefined) : undefined}
      className={`flex aspect-square flex-col items-center ${alignmentClass} overflow-hidden border-2 text-center shadow-xs ${cardClass} ${borderClass}`}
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

const WEEKDAY_COLORS: Record<number, { bannerBg: string; border: string }> = {
  1: { bannerBg: 'bg-blue-700', border: 'border-blue-600' },
  2: { bannerBg: 'bg-emerald-700', border: 'border-emerald-600' },
  3: { bannerBg: 'bg-amber-600', border: 'border-amber-500' },
  4: { bannerBg: 'bg-orange-600', border: 'border-orange-500' },
  5: { bannerBg: 'bg-rose-700', border: 'border-rose-600' },
  6: { bannerBg: 'bg-purple-700', border: 'border-purple-600' },
  0: { bannerBg: 'bg-teal-700', border: 'border-teal-600' },
};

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

  const weekdayTheme = WEEKDAY_COLORS[effectiveNow.getDay()] ?? WEEKDAY_COLORS[1];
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
          borderClass={config.noteBorderClass ?? config.borderClass}
          labelClass={config.labelClass}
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
        borderClass={config.borderClass}
        labelClass={config.labelClass}
        imageFrameClass={config.imageFrameClass}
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

  const isCompactTvSlot = (projSlot: ProjectedSlot) =>
    (projSlot.slot.slotType === 'meal' || projSlot.slot.slotType === 'info') &&
    !projSlot.cards.some((c) => c.isSpecialAppointment);

  const renderActivityOrAppointmentCard = (
    card: ProjectedCard,
    options: {
      compact?: boolean;
      tvLayout?: boolean;
      focusLayout?: boolean;
      adaptiveScale?: boolean;
      singleCard?: boolean;
      cardCount?: number;
      hideAppointmentHeader?: boolean;
    } = {}
  ) => {
    const compact = Boolean(options.compact);
    const tvLayout = Boolean(options.tvLayout);
    const focusLayout = Boolean(options.focusLayout);
    const adaptiveScale = Boolean(options.adaptiveScale);
    const singleCard = Boolean(options.singleCard);
    const cardCount = options.cardCount ?? 1;
    const isDenseTv = !adaptiveScale && tvLayout && cardCount >= 4;
    const isVeryDenseTv = !adaptiveScale && tvLayout && cardCount >= 6;
    const hideAppointmentHeader = Boolean(options.hideAppointmentHeader);
    const isSpecial = Boolean(card.isSpecialAppointment);
    const primaryRef = card.symbols.find((s) => s.role === 'primary');
    const altRef = card.symbols.find((s) => s.role === 'alternative');
    const hasAltPair = Boolean(primaryRef && altRef && !isSpecial);

    const avatarSize: 'sm' | 'md' | 'lg' = adaptiveScale
      ? 'lg'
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
          cardClass: 'w-36 shrink-0 rounded-2xl p-2 gap-1',
          baseFontPx: 16,
          minFontPx: 10.5,
          labelHeightPx: 30,
          imageFrameClass: 'rounded-xl bg-white',
        }
      : focusLayout
        ? {
            cardClass: 'w-36 min-w-0 shrink rounded-2xl p-2.5 gap-1.5',
            baseFontPx: 17,
            minFontPx: 11,
            labelHeightPx: 34,
            imageFrameClass: 'rounded-xl bg-white',
          }
        : tvLayout
          ? isVeryDenseTv
            ? {
                cardClass: 'w-18 min-w-0 max-w-full shrink rounded-xl p-1 gap-0.5',
                baseFontPx: 11,
                minFontPx: 8.5,
                labelHeightPx: 20,
                imageFrameClass: 'rounded-lg bg-white',
              }
            : isDenseTv
              ? {
                  cardClass: 'w-20 min-w-0 max-w-full shrink rounded-xl p-1.5 gap-0.5',
                  baseFontPx: 12,
                  minFontPx: 8.5,
                  labelHeightPx: 22,
                  imageFrameClass: 'rounded-lg bg-white',
                }
              : compact
                ? {
                    cardClass: 'w-22 min-w-0 max-w-full shrink rounded-2xl p-1.5 gap-1',
                    baseFontPx: 12.5,
                    minFontPx: 9,
                    labelHeightPx: 24,
                    imageFrameClass: 'rounded-lg bg-white',
                  }
                : {
                    cardClass: 'w-24 min-w-0 max-w-full shrink rounded-2xl p-1.5 gap-1',
                    baseFontPx: 13,
                    minFontPx: 9,
                    labelHeightPx: 24,
                    imageFrameClass: 'rounded-lg bg-white',
                  }
          : compact
            ? {
                cardClass: 'w-26 min-w-0 shrink rounded-2xl p-2 gap-1',
                baseFontPx: 13,
                minFontPx: 9.5,
                labelHeightPx: 26,
                imageFrameClass: 'rounded-lg bg-white',
              }
            : {
                cardClass: 'w-32 min-w-0 shrink rounded-2xl p-2 gap-1',
                baseFontPx: 15,
                minFontPx: 10,
                labelHeightPx: 28,
                imageFrameClass: 'rounded-xl bg-white',
              };

    const singleTileConfig = adaptiveScale
      ? {
          cardClass: 'w-40 shrink-0 rounded-2xl p-2.5 gap-1.5',
          baseFontPx: 18,
          minFontPx: 11,
          labelHeightPx: 34,
          imageFrameClass: 'rounded-xl bg-white',
        }
      : focusLayout
        ? {
            cardClass: 'w-44 rounded-2xl p-3 gap-1.5',
            baseFontPx: 20,
            minFontPx: 12,
            labelHeightPx: 40,
            imageFrameClass: 'rounded-xl bg-white',
          }
        : tvLayout
          ? isVeryDenseTv
            ? {
                cardClass: 'w-20 min-w-0 max-w-full shrink rounded-xl p-1 gap-0.5',
                baseFontPx: 11,
                minFontPx: 8.5,
                labelHeightPx: 20,
                imageFrameClass: 'rounded-lg bg-white',
              }
            : isDenseTv
              ? {
                  cardClass: 'w-24 min-w-0 max-w-full shrink rounded-2xl p-1.5 gap-1',
                  baseFontPx: 12,
                  minFontPx: 9,
                  labelHeightPx: 22,
                  imageFrameClass: 'rounded-lg bg-white',
                }
              : compact
                ? {
                    cardClass: 'w-24 min-w-0 max-w-full shrink rounded-2xl p-1.5 gap-1',
                    baseFontPx: 13,
                    minFontPx: 9,
                    labelHeightPx: 24,
                    imageFrameClass: 'rounded-lg bg-white',
                  }
                : {
                    cardClass: 'w-28 min-w-0 max-w-full shrink rounded-2xl p-2 gap-1',
                    baseFontPx: 14,
                    minFontPx: 9.5,
                    labelHeightPx: 26,
                    imageFrameClass: 'rounded-lg bg-white',
                  }
          : compact
            ? {
                cardClass: 'w-28 rounded-2xl p-2 gap-1',
                baseFontPx: 14,
                minFontPx: 9.5,
                labelHeightPx: 26,
                imageFrameClass: 'rounded-lg bg-white',
              }
            : {
                cardClass: 'w-36 rounded-2xl p-2.5 gap-1.5',
                baseFontPx: 16,
                minFontPx: 10.5,
                labelHeightPx: 32,
                imageFrameClass: 'rounded-xl bg-white',
              };

    const cardPadding = adaptiveScale
      ? 'p-4'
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
            cardClass: 'w-22 max-w-full min-w-0 rounded-2xl p-1.5 gap-0.5',
            baseFontPx: 11,
            minFontPx: 8.5,
            labelHeightPx: 22,
          }
        : avatarSize === 'md'
          ? {
              cardClass: 'w-28 max-w-full min-w-0 rounded-2xl p-1.5 gap-1',
              baseFontPx: 12,
              minFontPx: 9,
              labelHeightPx: 24,
            }
          : {
              cardClass: 'w-36 max-w-full min-w-0 rounded-2xl p-2 gap-1',
              baseFontPx: 14,
              minFontPx: 9.5,
              labelHeightPx: 28,
            };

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
        className={`flex flex-col items-center rounded-3xl border-2 text-center ${cardGap} ${cardPadding} ${
          adaptiveScale
            ? 'w-fit shrink-0'
            : tvLayout
              ? 'w-fit min-w-0 max-w-full shrink grow-0 basis-auto'
              : ''
        } ${
          isSpecial ? 'border-amber-400 bg-amber-50/50' : 'border-slate-200 bg-slate-50'
        }`}
      >
        {/* Row 1: Employees (or Special Appointment Time/Badge) */}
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

        {isSpecial && !hideAppointmentHeader && (
          <div className="flex max-w-full min-w-0 flex-wrap items-center justify-center gap-1.5">
            {card.startTime && (
              <span
                className={`rounded-xl bg-slate-900 font-black text-white tabular-nums ${
                  adaptiveScale
                    ? 'px-3 py-1 text-base'
                    : isVeryDenseTv
                      ? 'px-2 py-0.5 text-xs'
                      : 'px-2.5 py-1 text-sm'
                }`}
              >
                {card.startTime}
                {card.endTime ? ` – ${card.endTime}` : ''}
              </span>
            )}
            <span
              className={`inline-flex max-w-full items-center gap-1 rounded-full bg-amber-200 font-black tracking-wide text-amber-950 uppercase ${
                adaptiveScale ? 'px-3 py-1 text-xs' : 'px-2.5 py-1 text-[11px]'
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{dt('specialAppointmentBadge')}</span>
            </span>
          </div>
        )}

        {/* Row 2: Compact Activity Symbol(s) */}
        {hasAltPair && primaryRef && altRef ? (
          <div
            className={`flex items-center justify-center ${
              adaptiveScale
                ? 'flex-nowrap gap-2.5'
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
              borderClass: 'border-slate-300 bg-white',
              noteBorderClass: 'border-amber-300 bg-amber-50/70',
              labelClass: 'font-black text-slate-900',
              imageFrameClass: altTileConfig.imageFrameClass,
            })}

            <div
              title={dt('alternativeBadge')}
              aria-label={dt('alternativeBadge')}
              className={`flex shrink-0 items-center justify-center rounded-full border border-amber-300 bg-amber-100 text-amber-800 shadow-2xs ${
                adaptiveScale
                  ? 'h-9 w-9'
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
              borderClass: 'border-amber-300 bg-amber-50',
              noteBorderClass: 'border-amber-300 bg-amber-50',
              labelClass: 'font-black text-amber-950',
              imageFrameClass: 'rounded-lg bg-white/80',
            })}
          </div>
        ) : (
          card.symbols.length > 0 && (
            <div
              className={`flex items-center justify-center ${
                adaptiveScale
                  ? 'flex-nowrap gap-2.5'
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
                    borderClass: isSpecial
                      ? 'border-amber-400 bg-white'
                      : 'border-slate-300 bg-white',
                    noteBorderClass: 'border-amber-300 bg-amber-50/70',
                    labelClass: 'font-black text-slate-900',
                    imageFrameClass: singleTileConfig.imageFrameClass,
                  }
                )
              )}
            </div>
          )
        )}

        {card.label && (showCardLabels || card.symbols.length === 0) && (
          <div
            lang={displayLang}
            className={`card-label-hyphen line-clamp-2 max-w-full min-w-0 font-extrabold text-slate-900 ${
              adaptiveScale
                ? 'max-w-[360px] text-lg'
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
        )}

        {/* Row 3: Clients (with optional appointments directly underneath) */}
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
            {card.clients.map(({ person, embeddedAppointments }) => (
              <div
                key={person.id}
                className={`flex flex-col items-center gap-1.5 ${
                  adaptiveScale ? 'shrink-0' : 'max-w-full min-w-0 [&>*]:max-w-full'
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
                      className="flex max-w-full min-w-0 flex-col items-center gap-0.5"
                    >
                      {apptFirstSym && isProjectedNoteSymbol(apptFirstSym) ? (
                        <DisplayNoteCard
                          text={apptLabel || symLabel(apptFirstSym)}
                          lang={displayLang}
                          cardClass={apptTileConfig.cardClass}
                          baseFontPx={apptTileConfig.baseFontPx}
                          minFontPx={apptTileConfig.minFontPx}
                          labelHeightPx={apptTileConfig.labelHeightPx}
                          borderClass="border-amber-400 bg-amber-50"
                          labelClass="font-extrabold text-amber-950"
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
                          borderClass="border-amber-400 bg-amber-50"
                          labelClass="font-extrabold text-amber-950"
                          imageFrameClass="rounded-lg bg-white/80"
                        />
                      )}
                      {appt.startTime && (
                        <span
                          className={`font-black text-amber-900 tabular-nums ${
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
            ))}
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
      fillHeight?: boolean;
    } = {}
  ) => {
    if (options.tvLayout || options.focusLayout) {
      const fillHeight = Boolean(options.fillHeight);
      const layoutKey = `${displayLang}:${showCardLabels ? 'labels' : 'nolabels'}:${fillHeight ? 'fill' : 'auto'}:${cardsToRender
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
          maxScale={options.focusLayout ? 1.35 : fillHeight ? 1.25 : 0.9}
          comfortScale={0.65}
          autoWrapTargetScale={0.65}
          minHeightFloorPx={options.compact ? 175 : 210}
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

    const minColPx = options.compact ? 185 : 220;

    return (
      <div
        className="grid min-w-0 items-start gap-3 sm:gap-4"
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
    fillHeight = false
  ) => {
    const mealCard = cards[0];
    if (!mealCard) return null;
    const extraApptCards = cards.slice(1);
    const anchorRef =
      mealCard.symbols.find((s) => s.role === 'primary') ?? mealCard.symbols[0];
    const foodRefs = mealCard.symbols.filter((s) => s.role === 'food');

    const isSlim = compact || tvLayout;

    const anchorTileConfig = isSlim
      ? {
          cardClass: 'w-36 rounded-3xl p-2.5 gap-1.5',
          baseFontPx: 16,
          minFontPx: 10.5,
          labelHeightPx: 32,
        }
      : focusLayout
        ? {
            cardClass: 'w-56 rounded-3xl p-4 gap-2',
            baseFontPx: 24,
            minFontPx: 14,
            labelHeightPx: 48,
          }
        : {
            cardClass: 'w-48 rounded-3xl p-3.5 gap-1.5',
            baseFontPx: 20,
            minFontPx: 12,
            labelHeightPx: 40,
          };

    const foodTileConfig = isSlim
      ? {
          cardClass: 'w-32 rounded-3xl p-2.5 gap-1',
          baseFontPx: 14,
          minFontPx: 9.5,
          labelHeightPx: 28,
        }
      : focusLayout
        ? {
            cardClass: 'w-52 rounded-3xl p-4 gap-2',
            baseFontPx: 20,
            minFontPx: 12,
            labelHeightPx: 40,
          }
        : {
            cardClass: 'w-44 rounded-3xl p-3.5 gap-1.5',
            baseFontPx: 18,
            minFontPx: 11,
            labelHeightPx: 36,
          };

    const useFlexFill = fillHeight && extraApptCards.length > 0;

    return (
      <div className={useFlexFill ? 'flex min-h-0 flex-1 flex-col gap-4' : 'space-y-4'}>
        <div
          className={`flex shrink-0 flex-wrap items-center gap-4 rounded-3xl border-2 border-amber-200 bg-amber-50/45 ${
            tvLayout
              ? 'justify-center p-3.5'
              : isSlim
                ? 'p-3.5'
                : focusLayout
                  ? 'justify-center p-6 sm:p-8'
                  : 'p-5 sm:p-6'
          }`}
        >
          {anchorRef &&
            renderProjectedSymbolTile(anchorRef, 'meal-anchor', {
              cardClass: anchorTileConfig.cardClass,
              baseFontPx: anchorTileConfig.baseFontPx,
              minFontPx: anchorTileConfig.minFontPx,
              labelHeightPx: anchorTileConfig.labelHeightPx,
              borderClass: 'border-amber-400 bg-white',
              noteBorderClass: 'border-amber-400 bg-amber-50/70',
              labelClass: 'font-black text-slate-900',
              imageFrameClass: 'rounded-xl bg-white',
            })}

          {foodRefs.length > 0 && (
            <>
              <ArrowRight className="hidden h-8 w-8 shrink-0 text-amber-500 sm:block" />
              <div className="flex flex-wrap items-center gap-3">
                {foodRefs.map((symRef, idx) =>
                  renderProjectedSymbolTile(
                    symRef,
                    `${symRef.symbol?.id ?? 'note'}-${idx}`,
                    {
                      cardClass: foodTileConfig.cardClass,
                      baseFontPx: foodTileConfig.baseFontPx,
                      minFontPx: foodTileConfig.minFontPx,
                      labelHeightPx: foodTileConfig.labelHeightPx,
                      borderClass: 'border-slate-300 bg-white',
                      noteBorderClass: 'border-amber-300 bg-white',
                      labelClass: 'font-extrabold text-slate-900',
                      imageFrameClass: 'rounded-xl bg-white',
                    }
                  )
                )}
              </div>
            </>
          )}
        </div>

        {extraApptCards.length > 0 &&
          renderCardCollection(extraApptCards, {
            compact,
            tvLayout,
            focusLayout,
            fillHeight: useFlexFill,
          })}
      </div>
    );
  };

  const renderPlanInfoSlot = ({ slot, cards }: ProjectedSlot, compact = false) => (
    <section
      key={slot.id}
      className={`rounded-3xl border-4 border-slate-300 bg-white shadow-xs ${
        compact ? 'p-4' : 'p-5'
      }`}
    >
      <h2
        className={`border-b-2 border-slate-100 font-black text-slate-900 ${
          compact ? 'mb-3 pb-2 text-lg' : 'mb-4 pb-3 text-xl'
        }`}
      >
        {slot.title}
      </h2>

      {cards.length === 0 ? (
        <div className="py-2 text-sm font-medium text-slate-400">
          {dt('emptySlot')}
        </div>
      ) : (
        <div className="space-y-3">
          {cards.map((card) => (
            <div
              key={card.id}
              className={`flex flex-col items-center gap-3 rounded-2xl border-2 border-slate-200 bg-slate-50 text-center ${
                compact ? 'p-3' : 'p-4'
              }`}
            >
              {card.symbols.map((symRef, idx) =>
                renderProjectedSymbolTile(
                  symRef,
                  `${symRef.symbol?.id ?? 'note'}-${idx}`,
                  {
                    cardClass: compact
                      ? 'w-32 rounded-2xl p-2.5 gap-1'
                      : 'w-44 rounded-2xl p-3 gap-1.5',
                    baseFontPx: compact ? 15 : 18,
                    minFontPx: compact ? 10 : 11,
                    labelHeightPx: compact ? 30 : 36,
                    borderClass: 'border-slate-300 bg-white',
                    noteBorderClass: 'border-amber-300 bg-amber-50/70',
                    labelClass: 'font-black text-slate-900',
                    imageFrameClass: 'rounded-xl bg-white',
                  }
                )
              )}

              {card.label && (showCardLabels || card.symbols.length === 0) && (
                <div
                  lang={displayLang}
                  className="card-label-hyphen line-clamp-2 text-base font-extrabold text-slate-900"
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
                      size={compact ? 'sm' : 'md'}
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

  const renderSlotContent = (
    projSlot: ProjectedSlot,
    options: {
      compact?: boolean;
      tvLayout?: boolean;
      focusLayout?: boolean;
      fillHeight?: boolean;
    } = {}
  ) => {
    const { slot, cards, isFreeTime } = projSlot;

    if (isFreeTime) {
      return (
        <div
          className={`flex items-center gap-4 rounded-3xl border-2 border-dashed border-slate-300 bg-slate-50 px-5 py-5 ${
            options.tvLayout || options.focusLayout ? 'justify-center text-center' : ''
          } ${options.fillHeight ? 'my-auto' : ''}`}
        >
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-slate-200 text-slate-600">
            <Coffee className="h-9 w-9" />
          </div>
          <div>
            <div className="text-2xl font-black text-slate-800">{dt('freeTimeTitle')}</div>
            <div className="text-sm font-semibold text-slate-500">
              {dt('freeTimeSubtitle')}
            </div>
          </div>
        </div>
      );
    }

    if (cards.length === 0) {
      return (
        <div
          className={`py-3 text-lg font-medium text-slate-400 ${
            options.tvLayout || options.focusLayout ? 'text-center' : ''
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
        Boolean(options.fillHeight)
      );
    }

    const isSinglePersonlessCard =
      cards.length === 1 &&
      !cards[0].isSpecialAppointment &&
      cards[0].staff.length === 0 &&
      cards[0].clients.length === 0;

    if (isSinglePersonlessCard) {
      if (options.focusLayout || options.tvLayout) {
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

  return (
    <div
      lang={displayLang}
      className={`flex flex-col overflow-hidden select-none bg-slate-100 text-slate-900 ${
        isPreview
          ? 'h-full w-full min-h-0'
          : 'fixed inset-0 h-dvh w-screen'
      }`}
    >
      <header
        className={`${weekdayTheme.bannerBg} shrink-0 overflow-hidden text-white shadow-md ${
          isPreview
            ? isViewportFit
              ? 'px-4 py-3'
              : 'px-4 py-4 sm:px-5'
            : 'display-safe-header pb-3'
        }`}
      >
        <div className="flex w-full items-center justify-between gap-4">
          {targetClientHeaderPerson ? (
            <div className="flex min-w-0 items-center gap-4">
              <div className="rounded-2xl bg-white/95 p-1.5 shadow-sm">
                <PersonAvatar
                  person={targetClientHeaderPerson}
                  size="md"
                  lang={displayLang}
                  showLabel={showCardLabels}
                />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-bold opacity-90">
                  {payload?.display.name ?? fallbackDisplayId}
                </div>
                <h1 className="truncate text-2xl font-black tracking-tight sm:text-3xl">
                  {formattedDate}
                </h1>
              </div>
            </div>
          ) : (
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold opacity-90">
                {payload?.display.name ?? fallbackDisplayId}
              </div>
              <h1
                className={`truncate font-extrabold tracking-tight ${
                  isViewportFit ? 'text-2xl sm:text-3xl' : 'text-3xl'
                }`}
              >
                {formattedDate}
              </h1>
            </div>
          )}

          <div className="flex shrink-0 items-center gap-3">
            {simulatedTimeLabel && (
              <div className="rounded-full bg-amber-400 px-3 py-1 text-xs font-black text-slate-950 uppercase">
                {dt('simulatedTimeBadge', { time: simulatedTimeLabel })}
              </div>
            )}
            {!isPreview && !wsConnected && (
              <div
                title={dt('cachedOfflineHint')}
                className="inline-flex items-center gap-1.5 rounded-full bg-black/25 px-3 py-1 text-xs font-semibold"
              >
                <WifiOff className="h-4 w-4" />
              </div>
            )}
            <div
              className={`inline-flex items-center gap-2 rounded-2xl bg-white/15 font-black tabular-nums ${
                isViewportFit ? 'px-4 py-2 text-2xl' : 'px-5 py-2.5 text-3xl'
              }`}
            >
              <Clock className="h-6 w-6 sm:h-7 sm:w-7" />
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
        <AutoFitContainer className="p-3 sm:p-4" fitKey={fitKey}>
          {(!payload || payload.mode === 'unplanned') && (
            <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border-4 border-slate-300 bg-white p-16 text-center shadow-sm">
              <Clock className="mb-4 h-16 w-16 text-slate-400" />
              <h2 className="text-3xl font-extrabold text-slate-800">{dt('waitingTitle')}</h2>
              <p className="mt-2 max-w-lg text-lg text-slate-500">{dt('waitingSubtitle')}</p>
            </div>
          )}

          {/* 0. CURRENT / NEXT ITEM FOCUS DETAIL VIEW */}
          {payload?.mode === 'structured' && isFocusView && (() => {
            if (payload.targetClientMissing) {
              return (
                <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border-4 border-slate-300 bg-white p-12 text-center shadow-sm">
                  <Users className="mb-4 h-16 w-16 text-blue-500" />
                  <h2 className="text-3xl font-black text-slate-900">
                    {dt('clientMissingTitle')}
                  </h2>
                  <p className="mt-2 max-w-md text-lg text-slate-500">
                    {dt('clientMissingSubtitle')}
                  </p>
                </div>
              );
            }

            if (payload.targetClientAbsent) {
              return (
                <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border-4 border-slate-300 bg-white p-12 text-center shadow-sm">
                  <Coffee className="mb-4 h-16 w-16 text-slate-400" />
                  <h2 className="text-3xl font-black text-slate-900">
                    {dt('clientAbsentTitle')}
                  </h2>
                  <p className="mt-2 max-w-md text-lg text-slate-500">
                    {dt('clientAbsentSubtitle', { name: payload.targetClient?.name ?? '' })}
                  </p>
                </div>
              );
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
            return (
              <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border-4 border-emerald-200 bg-white p-12 text-center shadow-xs">
                <Sparkles className="mb-4 h-20 w-20 text-emerald-600" />
                <h2 className="text-4xl font-black text-slate-900">
                  {dt('dayCompleteTitle')}
                </h2>
                <p className="mt-3 max-w-lg text-xl font-medium text-slate-500">
                  {dt('dayCompleteSubtitle')}
                </p>
              </div>
            );
          }

          const focalSlot = focusResult.slot;
          const isNow = focusResult.timeState === 'now';

          return (
            <div className="flex h-full min-h-0 flex-col gap-4">
              {focusResult.calloutAppointments.length > 0 && (
                <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-2.5 shadow-2xs">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-200 px-3 py-1 text-xs font-black text-amber-950 uppercase">
                    <CalendarClock className="h-3.5 w-3.5" />
                    <span>{dt('betweenAppointmentCallout')}</span>
                  </span>
                  {focusResult.calloutAppointments.map((appt) => {
                    const firstSym = appt.symbols[0];
                    return (
                      <div
                        key={appt.id}
                        className="flex items-center gap-2 rounded-xl border border-amber-200 bg-white px-3 py-1.5"
                      >
                        {firstSym?.symbol && (
                          <img
                            src={firstSym.symbol.imageUrl}
                            alt={symLabel(firstSym)}
                            className="aspect-square h-8 w-8 rounded-lg object-contain"
                          />
                        )}
                        <span className="text-sm font-black text-slate-900 tabular-nums">
                          {appt.startTime}
                          {appt.endTime ? `–${appt.endTime}` : ''}
                        </span>
                        <span className="text-sm font-extrabold text-slate-800">
                          {appt.label || (firstSym ? symLabel(firstSym) : '')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <section
                className={`flex min-h-0 flex-1 flex-col rounded-3xl border-4 bg-white p-6 sm:p-8 ${
                  isNow
                    ? `${weekdayTheme.border} ring-4 ring-amber-300 shadow-lg`
                    : 'border-slate-300 shadow-sm'
                }`}
              >
                <div className="mb-5 flex shrink-0 flex-wrap items-center justify-between gap-4 border-b-2 border-slate-100 pb-4">
                  <div className="flex flex-wrap items-center gap-4">
                    {focalSlot.slot.startTime && (
                      <span className="rounded-2xl bg-slate-900 px-5 py-2 text-3xl font-black text-white tabular-nums">
                        {focalSlot.slot.startTime}
                        {focalSlot.slot.endTime ? ` – ${focalSlot.slot.endTime}` : ''}
                      </span>
                    )}
                    <h2 className="text-3xl font-black text-slate-900 sm:text-4xl">
                      {focalSlot.slot.title}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {focusResult.state === 'pinned' && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-4 py-1.5 text-sm font-black text-indigo-900 uppercase">
                        <Pin className="h-4 w-4" />
                        {dt('focusPinnedBadge')}
                      </span>
                    )}
                    {isNow && (
                      <span className="rounded-full bg-amber-400 px-5 py-1.5 text-lg font-black tracking-wider text-slate-950 uppercase">
                        {dt('now')}
                      </span>
                    )}
                    {focusResult.timeState === 'upcoming' && (
                      <span className="rounded-full bg-blue-100 px-4 py-1.5 text-base font-black text-blue-950">
                        {focusResult.state === 'upcoming' ? `${dt('next')} · ` : ''}
                        {focusResult.minutesUntilStart !== null
                          ? dt('focusStartsInMinutes', { minutes: focusResult.minutesUntilStart })
                          : ''}
                      </span>
                    )}
                    {focusResult.timeState === 'past' && (
                      <span className="rounded-full bg-slate-200 px-4 py-1.5 text-sm font-black text-slate-700 uppercase">
                        {dt('done')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                  {renderSlotContent(focalSlot, {
                    focusLayout: true,
                    fillHeight: true,
                  })}
                </div>
              </section>

              {focusResult.nextSlot && (
                <div className="flex shrink-0 items-center justify-between gap-3 rounded-2xl border-2 border-slate-200 bg-white px-5 py-3 shadow-xs">
                  <div className="flex items-center gap-3">
                    <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-black tracking-wider text-slate-700 uppercase">
                      {dt('focusNextUp')}
                    </span>
                    {focusResult.nextSlot.slot.startTime && (
                      <span className="text-base font-black text-slate-900 tabular-nums">
                        {focusResult.nextSlot.slot.startTime}
                      </span>
                    )}
                    <span className="text-lg font-extrabold text-slate-800">
                      {focusResult.nextSlot.slot.title}
                    </span>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* 1. LUNCH ROOM TV VIEW (16:9 Current & Next + Full-Day Info/Duties) */}
        {payload?.mode === 'structured' && isLunchRoomTvView && (() => {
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

          const primaryCompact = tvWindow.primarySlot
            ? isCompactTvSlot(tvWindow.primarySlot)
            : false;
          const secondaryCompact = tvWindow.secondarySlot
            ? isCompactTvSlot(tvWindow.secondarySlot)
            : false;

          let primarySizeClass = 'flex-1';
          let secondarySizeClass = 'flex-[2]';
          if (tvWindow.primarySlot && tvWindow.secondarySlot) {
            if (primaryCompact && !secondaryCompact) {
              primarySizeClass = 'shrink-0';
              secondarySizeClass = 'flex-1';
            } else if (!primaryCompact && secondaryCompact) {
              primarySizeClass = 'flex-1';
              secondarySizeClass = 'shrink-0';
            } else if (primaryCompact && secondaryCompact) {
              primarySizeClass = 'shrink-0';
              secondarySizeClass = 'shrink-0';
            } else {
              primarySizeClass = 'flex-[3]';
              secondarySizeClass = 'flex-[2]';
            }
          } else if (tvWindow.primarySlot && primaryCompact) {
            primarySizeClass = 'shrink-0';
          }

          const renderTvChronologyPanel = (
            projSlot: ProjectedSlot,
            kind: 'now' | 'next' | 'following',
            sizeClass: string
          ) => {
            const isNow = kind === 'now';
            const badgeText =
              kind === 'now'
                ? dt('now')
                : kind === 'next'
                  ? dt('next')
                  : dt('following');

            return (
              <section
                key={`${kind}-${projSlot.slot.id}`}
                className={`flex min-h-0 min-w-0 flex-col rounded-3xl border-4 bg-white p-4 sm:p-5 ${sizeClass} ${
                  isNow
                    ? `${weekdayTheme.border} ring-4 ring-amber-300 shadow-lg`
                    : 'border-slate-300 shadow-xs'
                }`}
              >
                <div className="mb-3 flex min-w-0 shrink-0 flex-wrap items-center justify-between gap-3 border-b-2 border-slate-100 pb-2.5">
                  <div className="flex min-w-0 items-center gap-3">
                    {projSlot.slot.startTime && (
                      <span
                        className={`rounded-2xl bg-slate-900 px-3.5 py-1.5 font-black text-white tabular-nums ${
                          isNow ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl'
                        }`}
                      >
                        {projSlot.slot.startTime}
                        {projSlot.slot.endTime ? ` – ${projSlot.slot.endTime}` : ''}
                      </span>
                    )}
                    <h2
                      className={`font-extrabold text-slate-900 ${
                        isNow ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'
                      }`}
                    >
                      {projSlot.slot.title}
                    </h2>
                  </div>

                  <span
                    className={`rounded-full px-4 py-1 text-sm font-black tracking-wider uppercase ${
                      isNow ? 'bg-amber-400 text-slate-950' : 'bg-slate-200 text-slate-800'
                    }`}
                  >
                    {badgeText}
                  </span>
                </div>

                <div
                  className={
                    sizeClass === 'shrink-0'
                      ? 'min-w-0'
                      : 'flex min-h-0 min-w-0 flex-1 flex-col'
                  }
                >
                  {renderSlotContent(projSlot, {
                    compact: !isNow,
                    tvLayout: true,
                    fillHeight: sizeClass !== 'shrink-0',
                  })}
                </div>
              </section>
            );
          };

          return (
            <div
              className={
                planInfoSlots.length > 0
                  ? 'grid h-full w-full min-w-0 gap-5 md:grid-cols-[minmax(0,1fr)_260px] lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]'
                  : 'flex h-full w-full min-w-0 flex-col'
              }
            >
              <div className="flex h-full min-h-0 min-w-0 flex-col gap-4">
                {tvWindow.calloutAppointments.length > 0 && (
                  <div className="flex min-w-0 shrink-0 flex-wrap items-center justify-center gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-2.5 shadow-2xs">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-200 px-3 py-1 text-xs font-black text-amber-950 uppercase">
                      <CalendarClock className="h-3.5 w-3.5" />
                      <span>{dt('betweenAppointmentCallout')}</span>
                    </span>
                    {tvWindow.calloutAppointments.map((appt) => {
                      const firstSym = appt.symbols[0];
                      return (
                        <div
                          key={appt.id}
                          className="flex items-center gap-2 rounded-xl border border-amber-200 bg-white px-3 py-1.5"
                        >
                          {firstSym?.symbol && (
                            <img
                              src={firstSym.symbol.imageUrl}
                              alt={symLabel(firstSym)}
                              className="aspect-square h-8 w-8 rounded-lg object-contain"
                            />
                          )}
                          <span className="text-sm font-black text-slate-900 tabular-nums">
                            {appt.startTime}
                            {appt.endTime ? `–${appt.endTime}` : ''}
                          </span>
                          <span className="text-sm font-extrabold text-slate-800">
                            {appt.label || (firstSym ? symLabel(firstSym) : '')}
                          </span>
                          {appt.clients.length > 0 && (
                            <div className="flex items-center gap-1 pl-1">
                              {appt.clients.map(({ person }) => (
                                <span
                                  key={person.id}
                                  className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-900"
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
                )}

                {tvWindow.state === 'day_complete' ? (
                  <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border-4 border-emerald-200 bg-white p-12 text-center shadow-xs">
                    <Sparkles className="mb-4 h-16 w-16 text-emerald-600" />
                    <h2 className="text-3xl font-black text-slate-900">
                      {dt('dayCompleteTitle')}
                    </h2>
                    <p className="mt-2 max-w-md text-lg font-medium text-slate-500">
                      {dt('dayCompleteSubtitle')}
                    </p>
                  </div>
                ) : (
                  <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4">
                    {tvWindow.primarySlot &&
                      tvWindow.primaryKind &&
                      renderTvChronologyPanel(
                        tvWindow.primarySlot,
                        tvWindow.primaryKind,
                        primarySizeClass
                      )}
                    {tvWindow.secondarySlot &&
                      tvWindow.secondaryKind &&
                      renderTvChronologyPanel(
                        tvWindow.secondarySlot,
                        tvWindow.secondaryKind,
                        secondarySizeClass
                      )}
                  </div>
                )}
              </div>

              {planInfoSlots.length > 0 && (
                <aside className="flex min-w-0 flex-col gap-4">
                  {planInfoSlots.map((slot) => renderPlanInfoSlot(slot, true))}
                </aside>
              )}
            </div>
          );
        })()}

        {/* 2. CLIENT ROOM PORTRAIT TABLET VIEW */}
        {payload?.mode === 'structured' && isSingleClientView && (() => {
          if (payload.targetClientMissing) {
            return (
              <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border-4 border-slate-300 bg-white p-12 text-center shadow-sm">
                <Users className="mb-4 h-16 w-16 text-blue-500" />
                <h2 className="text-3xl font-black text-slate-900">
                  {dt('clientMissingTitle')}
                </h2>
                <p className="mt-2 max-w-md text-lg text-slate-500">
                  {dt('clientMissingSubtitle')}
                </p>
              </div>
            );
          }

          if (payload.targetClientAbsent) {
            return (
              <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border-4 border-slate-300 bg-white p-12 text-center shadow-sm">
                <Coffee className="mb-4 h-16 w-16 text-slate-400" />
                <h2 className="text-3xl font-black text-slate-900">
                  {dt('clientAbsentTitle')}
                </h2>
                <p className="mt-2 max-w-md text-lg text-slate-500">
                  {dt('clientAbsentSubtitle', {
                    name: payload.targetClient?.name ?? '',
                  })}
                </p>
              </div>
            );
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
            <div className="space-y-6">
              {/* Compact Top Plan-Info & "Dein Dienst" Strip */}
              {planInfoSlots.length > 0 && (
                <section className="flex flex-wrap items-start justify-center gap-4">
                  {planInfoSlots.map(({ slot, cards }) => {
                    const isDuty = slot.slotType === 'duty';
                    const firstCard = cards[0];
                    const symRef = firstCard?.symbols[0];
                    const cardLabel =
                      firstCard?.label || (symRef ? symLabel(symRef) : slot.title);

                    const topRowNode = isDuty ? (
                      <span className="mx-auto inline-flex max-w-full items-center gap-1 rounded-full bg-teal-600 px-2.5 py-0.5 text-[11px] font-black text-white uppercase">
                        <Award className="h-3 w-3 shrink-0" />
                        <span className="truncate">{dt('yourDutyBadge')}</span>
                      </span>
                    ) : (
                      <span className="mx-auto max-w-full truncate text-[11px] font-black tracking-wide text-slate-500 uppercase">
                        {slot.title}
                      </span>
                    );

                    return (
                      <div key={slot.id} className="flex flex-col items-center gap-1.5">
                        {symRef && isProjectedNoteSymbol(symRef) ? (
                          <DisplayNoteCard
                            text={cardLabel}
                            lang={displayLang}
                            cardClass="w-40 rounded-3xl p-3 gap-1.5"
                            baseFontPx={15}
                            minFontPx={10}
                            labelHeightPx={30}
                            borderClass="border-amber-300 bg-amber-50/70"
                            labelClass="font-extrabold text-slate-900"
                            topRow={topRowNode}
                          />
                        ) : (
                          <SquareSymbolCard
                            imageUrl={symRef?.symbol?.imageUrl}
                            imageAlt={symRef ? symLabel(symRef) : slot.title}
                            label={cardLabel}
                            showLabel={showCardLabels}
                            lang={displayLang}
                            cardClass="w-40 rounded-3xl p-3 gap-1.5"
                            baseFontPx={15}
                            minFontPx={10}
                            labelHeightPx={30}
                            borderClass={
                              isDuty
                                ? 'border-teal-400 bg-teal-50/80'
                                : 'border-slate-300 bg-white'
                            }
                            labelClass="font-extrabold text-slate-900"
                            imageFrameClass="rounded-xl bg-white p-1"
                            topRow={topRowNode}
                          />
                        )}
                      </div>
                    );
                  })}
                </section>
              )}

              {/* Vertical Full-Day Personal Chronology */}
              <div className="space-y-4">
                {clientTimeline.map((item) => {
                  if (item.kind === 'appointment') {
                    const appt = item.appointment;
                    const apptState = payload.view.config.showNowIndicator
                      ? getSlotTimeState(appt.startTime ?? null, appt.endTime ?? null, effectiveNow)
                      : 'upcoming';
                    const firstSym = appt.symbols[0];

                    return (
                      <section
                        key={`client-appt-${appt.id}`}
                        className={`rounded-3xl border-4 border-amber-400 bg-white p-5 shadow-xs transition ${
                          apptState === 'past' ? 'opacity-60' : ''
                        }`}
                      >
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b-2 border-amber-100 pb-2.5">
                          <div className="flex items-center gap-3">
                            {appt.startTime && (
                              <span className="rounded-2xl bg-slate-900 px-3.5 py-1.5 text-xl font-black text-white tabular-nums">
                                {appt.startTime}
                                {appt.endTime ? ` – ${appt.endTime}` : ''}
                              </span>
                            )}
                            <h2 className="text-xl font-extrabold text-slate-900">
                              {appt.label ||
                                (firstSym ? symLabel(firstSym) : dt('specialAppointmentBadge'))}
                            </h2>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-200 px-3 py-1 text-xs font-black tracking-wider text-amber-950 uppercase">
                            <CalendarClock className="h-3.5 w-3.5" />
                            {dt('specialAppointmentBadge')}
                          </span>
                        </div>
                        {renderActivityOrAppointmentCard(
                          { ...appt, isSpecialAppointment: true },
                          { compact: true, singleCard: true, hideAppointmentHeader: true }
                        )}
                      </section>
                    );
                  }

                  const { slot, cards, isFreeTime } = item.slot;
                  const displayStart = item.displayStartTime;
                  const displayEnd = item.displayEndTime;
                  const timeState = payload.view.config.showNowIndicator
                    ? getSlotTimeState(displayStart, displayEnd, effectiveNow)
                    : 'upcoming';

                  if (timeState === 'past') {
                    const previewRef = cards[0]?.symbols[0] ?? null;
                    const previewSym = previewRef?.symbol ?? null;
                    const previewNote =
                      previewRef && isProjectedNoteSymbol(previewRef)
                        ? previewRef.noteText ?? null
                        : null;
                    return (
                      <section
                        key={slot.id}
                        className="flex items-center justify-between gap-4 rounded-2xl border-2 border-slate-200 bg-white/80 px-4 py-3 opacity-60"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
                          {displayStart && (
                            <span className="shrink-0 rounded-xl bg-slate-200 px-2.5 py-1 text-sm font-black text-slate-700 tabular-nums">
                              {displayStart}
                              {displayEnd ? ` – ${displayEnd}` : ''}
                            </span>
                          )}
                          <h2 className="truncate text-lg font-extrabold text-slate-700">
                            {slot.title}
                          </h2>
                        </div>
                        {previewSym && !isFreeTime ? (
                          <img
                            src={previewSym.imageUrl}
                            alt={resolveLocalizedSymbolLabel(previewSym, displayLang)}
                            className="aspect-square h-10 w-10 shrink-0 rounded-lg object-contain"
                          />
                        ) : previewNote && !isFreeTime ? (
                          <span className="max-w-[180px] shrink-0 truncate rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-extrabold text-slate-800">
                            {previewNote}
                          </span>
                        ) : null}
                      </section>
                    );
                  }

                  return (
                    <section
                      key={slot.id}
                      className={`rounded-3xl border-4 bg-white p-5 transition ${
                        timeState === 'now'
                          ? `${weekdayTheme.border} ring-4 ring-amber-300 shadow-lg`
                          : 'border-slate-300 shadow-xs'
                      }`}
                    >
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b-2 border-slate-100 pb-3">
                        <div className="flex items-center gap-3">
                          {displayStart && (
                            <span className="rounded-2xl bg-slate-900 px-3.5 py-1.5 text-xl font-black text-white tabular-nums">
                              {displayStart}
                              {displayEnd ? ` – ${displayEnd}` : ''}
                            </span>
                          )}
                          <h2 className="text-2xl font-extrabold text-slate-900">
                            {slot.title}
                          </h2>
                        </div>

                        {timeState === 'now' && (
                          <span className="rounded-full bg-amber-400 px-4 py-1 text-sm font-black tracking-wider text-slate-950 uppercase">
                            {dt('now')}
                          </span>
                        )}
                      </div>

                      <div className="space-y-4">
                        {renderSlotContent(item.slot)}

                        {item.interiorAppointments.length > 0 && (
                          <div className="flex flex-wrap items-start gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50/70 p-3">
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
                                      cardClass="w-32 rounded-2xl p-2 gap-1"
                                      baseFontPx={14}
                                      minFontPx={9.5}
                                      labelHeightPx={28}
                                      borderClass="border-amber-400 bg-white"
                                      labelClass="font-extrabold text-slate-900"
                                    />
                                  ) : (
                                    <SquareSymbolCard
                                      imageUrl={firstSym?.symbol?.imageUrl}
                                      imageAlt={firstSym ? symLabel(firstSym) : apptTitle}
                                      label={apptTitle || undefined}
                                      showLabel={showCardLabels}
                                      lang={displayLang}
                                      cardClass="w-32 rounded-2xl p-2 gap-1"
                                      baseFontPx={14}
                                      minFontPx={9.5}
                                      labelHeightPx={28}
                                      borderClass="border-amber-400 bg-white"
                                      labelClass="font-extrabold text-slate-900"
                                      imageFrameClass="rounded-lg bg-white"
                                    />
                                  )}
                                  <div className="flex flex-wrap items-center justify-center gap-1">
                                    {appt.startTime && (
                                      <span className="rounded-lg bg-slate-900 px-2 py-0.5 text-xs font-black text-white tabular-nums">
                                        {appt.startTime}
                                        {appt.endTime ? `–${appt.endTime}` : ''}
                                      </span>
                                    )}
                                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-black text-amber-950 uppercase">
                                      <CalendarClock className="h-3 w-3" />
                                      {dt('specialAppointmentBadge')}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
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
          !isSingleClientView && (() => {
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
              return (
                <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border-4 border-slate-300 bg-white p-12 text-center shadow-sm">
                  <Clock className="mb-4 h-14 w-14 text-slate-400" />
                  <h2 className="text-2xl font-black text-slate-800">
                    {dt('customSectionsEmpty')}
                  </h2>
                </div>
              );
            }

            if (timelineItems.length === 0 && planInfoSlots.length > 0) {
              return (
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {planInfoSlots.map((slot) => renderPlanInfoSlot(slot))}
                </div>
              );
            }

            return (
              <div
                className={
                  planInfoSlots.length > 0
                    ? 'grid w-full min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]'
                    : 'min-w-0'
                }
              >
                <div className="min-w-0 space-y-6">
                  {timelineItems.map((item) => {
                    if (item.kind === 'between_appointment') {
                      const appt = item.appointment;
                      const firstSym = appt.symbols[0];
                      return (
                        <section
                          key={`between-${appt.id}`}
                          className="rounded-3xl border-4 border-amber-400 bg-white p-6 shadow-xs"
                        >
                          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b-2 border-amber-100 pb-3">
                            <div className="flex items-center gap-4">
                              {appt.startTime && (
                                <span className="rounded-2xl bg-slate-900 px-4 py-2 text-2xl font-black text-white tabular-nums">
                                  {appt.startTime}
                                  {appt.endTime ? ` – ${appt.endTime}` : ''}
                                </span>
                              )}
                              <h2 className="text-2xl font-extrabold text-slate-900">
                                {appt.label ||
                                  (firstSym
                                    ? symLabel(firstSym)
                                    : dt('specialAppointmentBadge'))}
                              </h2>
                            </div>
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-200 px-4 py-1 text-xs font-black tracking-wider text-amber-950 uppercase">
                              <CalendarClock className="h-4 w-4" />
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

                    return (
                      <section
                        key={slot.id}
                        className={`min-w-0 rounded-3xl border-4 bg-white p-6 transition ${
                          timeState === 'now'
                            ? `${weekdayTheme.border} ring-4 ring-amber-300 shadow-lg`
                            : timeState === 'past'
                              ? 'border-slate-200 opacity-60'
                              : 'border-slate-300 shadow-xs'
                        }`}
                      >
                        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b-2 border-slate-100 pb-4">
                          <div className="flex items-center gap-4">
                            {slot.startTime && (
                              <span className="rounded-2xl bg-slate-900 px-4 py-2 text-2xl font-black text-white tabular-nums">
                                {slot.startTime}
                                {slot.endTime ? ` – ${slot.endTime}` : ''}
                              </span>
                            )}
                            <h2 className="text-2xl font-extrabold text-slate-900">
                              {slot.title}
                            </h2>
                          </div>

                          {timeState === 'now' && (
                            <span className="rounded-full bg-amber-400 px-5 py-1.5 text-base font-black tracking-wider text-slate-950 uppercase">
                              {dt('now')}
                            </span>
                          )}
                        </div>

                        {renderSlotContent(item.slot, {
                          tvLayout: payload.view.viewType === 'group_overview',
                          fillHeight: false,
                        })}
                      </section>
                    );
                  })}
                </div>

                {planInfoSlots.length > 0 && (
                  <aside className="space-y-6">
                    {planInfoSlots.map((slot) => renderPlanInfoSlot(slot))}
                  </aside>
                )}
              </div>
            );
          })()}
        </AutoFitContainer>
      </main>
    </div>
  );
}
