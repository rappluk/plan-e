import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Layers,
  Lightbulb,
  ListChecks,
  StickyNote,
} from 'lucide-react';
import { Fragment, type ReactNode } from 'react';

export interface MarkdownContentProps {
  content: string;
  /** Use `inline` for single-line strips like the wizard hint bar. */
  variant?: 'block' | 'inline';
  className?: string;
}

export type MarkdownTone =
  | 'neutral'
  | 'petrol'
  | 'staff'
  | 'client'
  | 'due'
  | 'warning'
  | 'terracotta';

export type MarkdownIconName =
  | 'list'
  | 'layers'
  | 'info'
  | 'warning'
  | 'tip'
  | 'note'
  | 'check'
  | 'none';

type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'code'; value: string }
  | { type: 'link'; label: string; href: string };

export type BlockNode =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'hr' }
  | {
      type: 'container';
      tone: MarkdownTone;
      icon: MarkdownIconName;
      title?: string;
      children: BlockNode[];
    };

const INLINE_PATTERN =
  /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*|\[[^\]\n]+\]\(([^)\s]+)\))/g;

const TONE_MAP: Record<string, MarkdownTone> = {
  neutral: 'neutral',
  card: 'neutral',
  petrol: 'petrol',
  info: 'petrol',
  staff: 'staff',
  green: 'staff',
  tip: 'staff',
  success: 'staff',
  client: 'client',
  blue: 'client',
  due: 'due',
  teal: 'due',
  warning: 'warning',
  amber: 'warning',
  honey: 'warning',
  note: 'warning',
  terracotta: 'terracotta',
  danger: 'terracotta',
  red: 'terracotta',
};

const ICON_MAP: Record<string, MarkdownIconName> = {
  list: 'list',
  layers: 'layers',
  info: 'info',
  warning: 'warning',
  tip: 'tip',
  note: 'note',
  check: 'check',
  none: 'none',
};

const DEFAULT_ICON_BY_TONE: Record<MarkdownTone, MarkdownIconName> = {
  neutral: 'list',
  petrol: 'info',
  staff: 'layers',
  client: 'info',
  due: 'check',
  warning: 'warning',
  terracotta: 'warning',
};

const TONE_STYLES: Record<
  MarkdownTone,
  { box: string; accentText: string; dot: string }
> = {
  neutral: {
    box: 'border-[var(--border-hairline)] bg-[var(--bg-card-sub)]',
    accentText: 'text-[var(--brand-petrol)]',
    dot: 'bg-[var(--brand-petrol)]',
  },
  petrol: {
    box: 'border-[var(--brand-petrol-border)] bg-[var(--brand-petrol-soft)]/70',
    accentText: 'text-[var(--brand-petrol)]',
    dot: 'bg-[var(--brand-petrol)]',
  },
  staff: {
    box: 'border-[var(--role-staff-border)] bg-[var(--role-staff-soft)]/55',
    accentText: 'text-[var(--role-staff)]',
    dot: 'bg-[var(--role-staff)]',
  },
  client: {
    box: 'border-[var(--role-client-border)] bg-[var(--role-client-soft)]/60',
    accentText: 'text-[var(--role-client)]',
    dot: 'bg-[var(--role-client)]',
  },
  due: {
    box: 'border-[var(--role-due-border)] bg-[var(--role-due-soft)]/70',
    accentText: 'text-[var(--role-due)]',
    dot: 'bg-[var(--role-due)]',
  },
  warning: {
    box: 'border-[var(--accent-honey-border)] bg-[var(--accent-honey-soft)]/75',
    accentText: 'text-[var(--accent-honey)]',
    dot: 'bg-[var(--accent-honey)]',
  },
  terracotta: {
    box: 'border-[var(--accent-terracotta-border)] bg-[var(--accent-terracotta-soft)]/75',
    accentText: 'text-[var(--accent-terracotta)]',
    dot: 'bg-[var(--accent-terracotta)]',
  },
};

function renderContainerIcon(icon: MarkdownIconName, className: string) {
  switch (icon) {
    case 'list':
      return <ListChecks className={className} aria-hidden="true" />;
    case 'layers':
      return <Layers className={className} aria-hidden="true" />;
    case 'info':
      return <Info className={className} aria-hidden="true" />;
    case 'warning':
      return <AlertTriangle className={className} aria-hidden="true" />;
    case 'tip':
      return <Lightbulb className={className} aria-hidden="true" />;
    case 'note':
      return <StickyNote className={className} aria-hidden="true" />;
    case 'check':
      return <CheckCircle2 className={className} aria-hidden="true" />;
    case 'none':
      return null;
  }
}

function parseContainerHeader(rawKind: string, rawRest: string): {
  tone: MarkdownTone;
  icon: MarkdownIconName;
  title?: string;
} {
  let tone: MarkdownTone = TONE_MAP[rawKind.toLowerCase()] ?? 'neutral';
  let icon: MarkdownIconName | undefined;
  let title: string | undefined;

  const rest = rawRest.trim();
  if (!rest) {
    return {
      tone,
      icon: DEFAULT_ICON_BY_TONE[tone],
    };
  }

  // Parse key="value" or key=value attributes; if none match, treat the whole rest as a title.
  const attrPattern = /(\w+)=(?:"([^"]*)"|'([^']*)'|([^\s]+))/g;
  let matchedAnyAttr = false;
  for (const match of rest.matchAll(attrPattern)) {
    matchedAnyAttr = true;
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    if (key === 'tone' && TONE_MAP[val.toLowerCase()]) {
      tone = TONE_MAP[val.toLowerCase()];
    } else if (key === 'icon' && ICON_MAP[val.toLowerCase()]) {
      icon = ICON_MAP[val.toLowerCase()];
    } else if (key === 'title' && val.trim()) {
      title = val.trim();
    }
  }

  if (!matchedAnyAttr) {
    title = rest;
  }

  return {
    tone,
    icon: icon ?? DEFAULT_ICON_BY_TONE[tone],
    ...(title ? { title } : {}),
  };
}

function sanitizeHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  return null;
}

export function tokenizeInlineMarkdown(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(INLINE_PATTERN)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, start) });
    }

    const full = match[0];
    if (full.startsWith('**') && full.endsWith('**')) {
      tokens.push({ type: 'bold', value: full.slice(2, -2) });
    } else if (full.startsWith('`') && full.endsWith('`')) {
      tokens.push({ type: 'code', value: full.slice(1, -1) });
    } else if (full.startsWith('*') && full.endsWith('*')) {
      tokens.push({ type: 'italic', value: full.slice(1, -1) });
    } else if (full.startsWith('[')) {
      const closeBracket = full.indexOf('](');
      const label = full.slice(1, closeBracket);
      const rawHref = full.slice(closeBracket + 2, -1);
      const safeHref = sanitizeHref(rawHref);
      if (safeHref) {
        tokens.push({ type: 'link', label, href: safeHref });
      } else {
        tokens.push({ type: 'text', value: label });
      }
    }

    lastIndex = start + full.length;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return tokens;
}

export function parseMarkdownBlocks(content: string): BlockNode[] {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: BlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (!trimmed) {
      i++;
      continue;
    }

    const containerStart = /^:::(\w+)(?:\s+(.*))?$/.exec(trimmed);
    if (containerStart) {
      const header = parseContainerHeader(
        containerStart[1],
        containerStart[2] ?? ''
      );
      const innerLines: string[] = [];
      let depth = 1;
      i++;
      while (i < lines.length && depth > 0) {
        const innerTrimmed = lines[i].trim();
        if (innerTrimmed === ':::') {
          depth--;
          if (depth === 0) {
            i++;
            break;
          }
        } else if (/^:::\w+/.test(innerTrimmed)) {
          depth++;
        }
        innerLines.push(lines[i]);
        i++;
      }
      blocks.push({
        type: 'container',
        tone: header.tone,
        icon: header.icon,
        ...(header.title ? { title: header.title } : {}),
        children: parseMarkdownBlocks(innerLines.join('\n')),
      });
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2].trim(),
      });
      i++;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    const paragraphLines: string[] = [];
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        !next ||
        next === ':::' ||
        /^:::\w+/.test(next) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(next) ||
        /^(#{1,4})\s+/.test(next) ||
        next.startsWith('>') ||
        /^[-*+]\s+/.test(next) ||
        /^\d+\.\s+/.test(next)
      ) {
        break;
      }
      paragraphLines.push(next);
      i++;
    }
    blocks.push({ type: 'paragraph', text: paragraphLines.join(' ') });
  }

  return blocks;
}

/** Strips basic inline markdown markers for plain attributes like `title`. */
export function stripInlineMarkdown(text: string): string {
  return tokenizeInlineMarkdown(text)
    .map((tok) => (tok.type === 'link' ? tok.label : tok.value))
    .join('');
}

function renderInline(text: string): ReactNode[] {
  return tokenizeInlineMarkdown(text).map((tok, idx) => {
    switch (tok.type) {
      case 'bold':
        return (
          <strong key={idx} className="font-bold text-[var(--ink-primary)]">
            {tok.value}
          </strong>
        );
      case 'italic':
        return (
          <em key={idx} className="italic">
            {tok.value}
          </em>
        );
      case 'code':
        return (
          <code
            key={idx}
            className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-card)]/80 px-1.5 py-0.5 font-mono text-[0.9em] font-semibold text-[var(--ink-primary)]"
          >
            {tok.value}
          </code>
        );
      case 'link': {
        const external =
          tok.href.startsWith('http://') || tok.href.startsWith('https://');
        return (
          <a
            key={idx}
            href={tok.href}
            target={external ? '_blank' : undefined}
            rel={external ? 'noopener noreferrer' : undefined}
            className="font-semibold text-[var(--brand-petrol)] underline decoration-[var(--brand-petrol)]/40 underline-offset-2 hover:decoration-[var(--brand-petrol)]"
          >
            {tok.label}
          </a>
        );
      }
      case 'text':
      default:
        return <Fragment key={idx}>{tok.value}</Fragment>;
    }
  });
}

function renderBlocks(
  blocks: BlockNode[],
  dotClass: string,
  spacingClass = 'space-y-4'
): ReactNode {
  return (
    <div className={spacingClass}>
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'container': {
            const style = TONE_STYLES[block.tone];
            const iconEl = renderContainerIcon(
              block.icon,
              `h-4 w-4 shrink-0 ${style.accentText}`
            );
            return (
              <section key={idx} className="space-y-2.5">
                {block.title && (
                  <h4 className="flex items-center gap-2 text-[12px] font-extrabold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    {iconEl}
                    <span>{renderInline(block.title)}</span>
                  </h4>
                )}
                <div
                  className={`rounded-[14px] border-[1.5px] p-4 text-[14px] font-medium leading-relaxed text-[var(--ink-secondary)] ${style.box}`}
                >
                  {renderBlocks(block.children, style.dot, 'space-y-2.5')}
                </div>
              </section>
            );
          }
          case 'heading': {
            if (block.level === 1) {
              return (
                <h2
                  key={idx}
                  className="font-display pt-1 text-[18px] font-semibold leading-snug text-[var(--ink-primary)] first:pt-0"
                >
                  {renderInline(block.text)}
                </h2>
              );
            }
            if (block.level === 2) {
              return (
                <h3
                  key={idx}
                  className="font-display pt-1.5 text-[16px] font-semibold leading-snug text-[var(--ink-primary)] first:pt-0"
                >
                  {renderInline(block.text)}
                </h3>
              );
            }
            return (
              <h4
                key={idx}
                className="pt-2 text-[12px] font-extrabold uppercase tracking-[0.08em] text-[var(--ink-muted)] first:pt-0"
              >
                {renderInline(block.text)}
              </h4>
            );
          }
          case 'paragraph':
            return <p key={idx}>{renderInline(block.text)}</p>;
          case 'ul':
            return (
              <ul key={idx} className="space-y-2">
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx} className="flex items-start gap-2.5">
                    <span
                      className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`}
                      aria-hidden="true"
                    />
                    <span>{renderInline(item)}</span>
                  </li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol
                key={idx}
                className="list-decimal space-y-2 pl-5 marker:font-bold marker:text-[var(--brand-petrol)]"
              >
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx}>{renderInline(item)}</li>
                ))}
              </ol>
            );
          case 'blockquote':
            return (
              <blockquote
                key={idx}
                className="rounded-[12px] border border-[var(--border-hairline)] border-l-[3px] border-l-[var(--brand-petrol)] bg-[var(--bg-card-sub)] px-4 py-3 text-[13.5px] leading-relaxed text-[var(--ink-secondary)]"
              >
                {renderInline(block.lines.join(' '))}
              </blockquote>
            );
          case 'hr':
            return (
              <hr
                key={idx}
                className="my-2 border-0 border-t border-[var(--border-hairline)]"
              />
            );
        }
      })}
    </div>
  );
}

export function MarkdownContent({
  content,
  variant = 'block',
  className = '',
}: MarkdownContentProps) {
  if (variant === 'inline') {
    return (
      <span className={className}>{renderInline(content.trim())}</span>
    );
  }

  const blocks = parseMarkdownBlocks(content);

  return (
    <div
      className={[
        'text-[14px] font-medium leading-relaxed text-[var(--ink-secondary)]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {renderBlocks(blocks, 'bg-[var(--brand-petrol)]', 'space-y-5')}
    </div>
  );
}
