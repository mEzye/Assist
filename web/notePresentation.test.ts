import { describe, expect, it } from 'vitest';
import type { Note } from './model';
import { noteExcerpt, readingBody } from './notePresentation';

const note = (title: string, body: string): Note => ({ id: '1', boardId: 'b', title, body });

describe('readingBody', () => {
  it('drops a leading heading that repeats the title (LF and CRLF)', () => {
    expect(readingBody(note('Plan', '# Plan\n\nText'))).toBe('Text');
    expect(readingBody(note('Plan', '# Plan\r\n\r\nText'))).toBe('Text');
  });

  it('ignores surrounding whitespace when comparing heading and title', () => {
    expect(readingBody(note('Plan ', '# Plan  \nText'))).toBe('Text');
  });

  it('keeps a heading that differs from the title, or is not at the start', () => {
    expect(readingBody(note('Plan', '# Other\nText'))).toBe('# Other\nText');
    expect(readingBody(note('Plan', 'Intro\n# Plan'))).toBe('Intro\n# Plan');
  });

  it('handles a body that is only the title heading', () => {
    expect(readingBody(note('Plan', '# Plan'))).toBe('');
  });
});

describe('noteExcerpt', () => {
  it('uses the first non-empty line without markdown markers', () => {
    expect(noteExcerpt(note('T', '\n\n## Hello world'))).toBe('Hello world');
    expect(noteExcerpt(note('T', '* - > item'))).toBe('item');
  });

  it('skips the duplicated title heading', () => {
    expect(noteExcerpt(note('Plan', '# Plan\nFirst line'))).toBe('First line');
  });

  it('truncates to 100 characters and is empty for blank notes', () => {
    expect(noteExcerpt(note('T', 'a'.repeat(300)))).toHaveLength(100);
    expect(noteExcerpt(note('T', '  \n # \n'))).toBe('');
  });
});
