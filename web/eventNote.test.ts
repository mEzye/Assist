import { describe, expect, it } from 'vitest';
import { withDateHeading } from './eventNote';

describe('withDateHeading', () => {
  it('starts an empty note with the heading', () => {
    expect(withDateHeading('', '2026-12-25')).toBe('## 25.12.2026\n\n');
  });

  it('puts a newer date on top, after front matter and the title', () => {
    expect(withDateHeading('---\ntag: a\n---\n# Gym\n\n## 18.12.2026\n\nlegs', '2026-12-25'))
      .toBe('---\ntag: a\n---\n# Gym\n\n## 25.12.2026\n\n## 18.12.2026\n\nlegs');
  });

  it('leaves a note that has this date or a newer one', () => {
    const body = '## 01.01.2027\n\nplan\n\n## 25.12.2026\n\ndone';
    expect(withDateHeading(body, '2026-12-25')).toBe(body);
    expect(withDateHeading(body, '2026-12-28')).toBe(body);
  });

  it('keeps the date of a section that has only smaller headings', () => {
    expect(withDateHeading('## 18.12.2026\n\n### Warm-up\n\nbike', '2026-12-25'))
      .toBe('## 25.12.2026\n\n## 18.12.2026\n\n### Warm-up\n\nbike');
  });

  it('gives an empty newest section the new date', () => {
    expect(withDateHeading('## 18.12.2026\n\n\n## 11.12.2026\n\nlegs', '2026-12-25'))
      .toBe('## 25.12.2026\n\n\n## 11.12.2026\n\nlegs');
    // Also after a look at a later date.
    expect(withDateHeading('## 01.01.2027\n\n## 18.12.2026\n\nlegs', '2026-12-25'))
      .toBe('## 25.12.2026\n\n## 18.12.2026\n\nlegs');
  });
});
