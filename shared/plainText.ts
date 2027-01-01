// Text of a Markdown line for places that cannot show formatting: titles on cards, lists, reminders.

const marks: [RegExp, string][] = [
  [/!?\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1'],
  [/!?\[([^\]]*)\]\([^()\s]*(?:\s+"[^"]*")?\)/g, '$1'],
  [/(\*\*|__|~~|==)(?=\S)(.+?)(?<=\S)\1/g, '$2'],
  // A single mark only around whole words: `2*3*4` and `snake_case_name` stay.
  [/(?<![\p{L}\p{N}_*])([*_])(?=\S)([^*_]+?)(?<=\S)\1(?![\p{L}\p{N}_*])/gu, '$2'],
  [/`([^`]+)`/g, '$1'],
];

/** `**Call** [Ann](https://…)` is `Call Ann`. */
export const withoutMarks = (text: string) =>
  marks.reduce((result, [mark, inside]) => result.replace(mark, inside), text);
