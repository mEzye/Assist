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

  it('reads a task line as its title, without the box, the date and the marks', () => {
    expect(noteExcerpt(note('T', '- [ ] Call **Ann** @2027-01-02 09:15-11:00 ^t-ab12cd'))).toBe('Call Ann');
    expect(noteExcerpt(note('T', '**Bold** 2*3*4 snake_case_name `code` [site](https://a.b)'))).toBe('Bold 2*3*4 snake_case_name code site');
  });

  it('skips the duplicated title heading', () => {
    expect(noteExcerpt(note('Plan', '# Plan\nFirst line'))).toBe('First line');
  });

  it('truncates to 100 characters and is empty for blank notes', () => {
    expect(noteExcerpt(note('T', 'a'.repeat(300)))).toHaveLength(100);
    expect(noteExcerpt(note('T', '  \n # \n'))).toBe('');
  });
});
