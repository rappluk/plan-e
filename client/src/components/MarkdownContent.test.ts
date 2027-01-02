import { describe, expect, it } from 'vitest';
import {
  parseMarkdownBlocks,
  stripInlineMarkdown,
  tokenizeInlineMarkdown,
} from './MarkdownContent';

describe('MarkdownContent helpers', () => {
  it('tokenizes inline bold, italic, code, and safe links', () => {
    const tokens = tokenizeInlineMarkdown(
      'Nutze **Fett**, *Kursiv*, `+` und [Hilfe](https://example.com).'
    );

    expect(tokens).toEqual([
      { type: 'text', value: 'Nutze ' },
      { type: 'bold', value: 'Fett' },
      { type: 'text', value: ', ' },
      { type: 'italic', value: 'Kursiv' },
      { type: 'text', value: ', ' },
      { type: 'code', value: '+' },
      { type: 'text', value: ' und ' },
      { type: 'link', label: 'Hilfe', href: 'https://example.com' },
      { type: 'text', value: '.' },
    ]);
  });

  it('neutralizes unsafe link schemes', () => {
    const tokens = tokenizeInlineMarkdown('[Click](javascript:alert)');
    expect(tokens).toEqual([{ type: 'text', value: 'Click' }]);
  });

  it('strips inline markdown for plain title tooltips', () => {
    expect(
      stripInlineMarkdown('Wähle **Hauptaktivität** und `+` ([Info](/help))')
    ).toBe('Wähle Hauptaktivität und + (Info)');
  });

  it('parses headings, lists, blockquotes, paragraphs, and hr', () => {
    const md = [
      '### Was du hier machst',
      '',
      'Ein kurzer Absatz',
      'über zwei Zeilen.',
      '',
      '- Punkt eins',
      '- Punkt **zwei**',
      '',
      '1. Erstes',
      '2. Zweites',
      '',
      '> Hinweis im Kasten',
      '',
      '---',
    ].join('\n');

    expect(parseMarkdownBlocks(md)).toEqual([
      { type: 'heading', level: 3, text: 'Was du hier machst' },
      { type: 'paragraph', text: 'Ein kurzer Absatz über zwei Zeilen.' },
      { type: 'ul', items: ['Punkt eins', 'Punkt **zwei**'] },
      { type: 'ol', items: ['Erstes', 'Zweites'] },
      { type: 'blockquote', lines: ['Hinweis im Kasten'] },
      { type: 'hr' },
    ]);
  });

  it('parses styled container directives with attributes and shorthand titles', () => {
    const md = [
      ':::card tone="neutral" icon="list" title="Was du hier machst"',
      '- Erster Schritt',
      ':::',
      '',
      ':::staff Zusammenspiel & Displays',
      '- **Display** zeigt beide Optionen',
      ':::',
      '',
      ':::warning',
      'Achtung!',
      ':::',
    ].join('\n');

    expect(parseMarkdownBlocks(md)).toEqual([
      {
        type: 'container',
        tone: 'neutral',
        icon: 'list',
        title: 'Was du hier machst',
        children: [{ type: 'ul', items: ['Erster Schritt'] }],
      },
      {
        type: 'container',
        tone: 'staff',
        icon: 'layers',
        title: 'Zusammenspiel & Displays',
        children: [
          { type: 'ul', items: ['**Display** zeigt beide Optionen'] },
        ],
      },
      {
        type: 'container',
        tone: 'warning',
        icon: 'warning',
        children: [{ type: 'paragraph', text: 'Achtung!' }],
      },
    ]);
  });
});
