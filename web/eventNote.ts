// The note of an event: its paperclip and the date headings of a repeating one.

const dateHeading = /^## (\d{2})\.(\d{2})\.(\d{4})[ \t]*$/;

/** `body` with a heading for `date` (YYYY-MM-DD) on top, newest first. */
export function withDateHeading(body: string, date: string) {
  const [year, month, day] = date.split('-');
  const heading = `## ${day}.${month}.${year}`;
  const lines = body.split('\n');
  const dated = lines.flatMap((text, line) => {
    const found = dateHeading.exec(text.trimEnd());
    return found ? [{ key: `${found[3]}-${found[2]}-${found[1]}`, line }] : [];
  }).sort((a, b) => b.key.localeCompare(a.key));
  const [newest, second] = dated;
  // The note has this date already.
  if (dated.some(({ key }) => key === date)) return body;
  if (newest && !(second && second.key > date)) {
    const rest = lines.slice(newest.line + 1);
    // A smaller heading belongs to the section.
    const next = rest.findIndex((text) => /^#{1,2}\s/.test(text));
    // Nothing was written under it: it takes this date, also when it was opened for a later one.
    if (rest.slice(0, next < 0 ? rest.length : next).every((text) => !text.trim())) {
      lines[newest.line] = heading;
      return lines.join('\n');
    }
  }
  // The note has moved past this date.
  if (newest && newest.key > date) return body;
  // Front matter, then a `# Title` line: the heading goes after them.
  const front = /^---\r?\n(?:[\s\S]*?\r?\n)??---[ \t]*(?:\r?\n|$)/.exec(body)?.[0] ?? '';
  const title = /^(?:[ \t]*\r?\n)*# .*(?:\r?\n|$)/.exec(body.slice(front.length))?.[0] ?? '';
  const start = front + title;
  const rest = body.slice(start.length).replace(/^(?:[ \t]*\r?\n)+/, '');
  const before = start && start.replace(/\s*$/, '') + '\n\n';
  return `${before}${heading}\n\n${rest}`;
}
