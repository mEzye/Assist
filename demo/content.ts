// Everything the demo shows and types. Times are minutes from midnight, see `at`.
const at = (hour: number, minute = 0) => hour * 60 + minute;

/** The clock in the page is frozen here, so every recording looks the same. */
export const now = { date: '2026-11-30', time: '15:42' };

export const account = { name: 'Alex', email: 'alex@example.com', password: 'demo-password' };

type DemoTask = {
  title: string; date?: string | null; start?: number; end?: number; done?: boolean;
  repeat?: { unit: 'day' | 'week' | 'month'; every: number; days: number[] | null; until: string | null };
  /** The title of a note on the same board, clipped to this event. */
  clippedNote?: string;
};
type DemoNote = { title: string; body: string };
type DemoBoard = { title: string; color: string; tasks: DemoTask[]; notes: DemoNote[] };

/** The board every account starts with. It shows the tasks and notes of all the boards below. */
export const homeBoard = 'Home';

// A task without `start` lasts all day, one without `end` is a point in time, `date: null` goes to "No date".
// Tasks of different boards that overlap are shown as a stack. Checkbox lines in notes become tasks too.
export const boards: DemoBoard[] = [
  {
    title: 'Work',
    color: '#2865f6',
    tasks: [
      { title: 'Send the invoice' },
      {
        title: 'Weekly planning', start: at(12, 15), end: at(13, 30), done: true,
        repeat: { unit: 'week', every: 1, days: [1], until: null },
      },
      { title: 'Quarterly report', start: at(13, 45), end: at(15, 30), clippedNote: 'Quarterly report' },
      { title: 'Team sync', start: at(16, 15), end: at(17, 30) },
      { title: 'Client call', date: '2026-12-01', start: at(15), end: at(16) },
    ],
    notes: [
      { title: 'Meeting notes', body: 'New KPIs for the team' },
      {
        title: 'Quarterly report',
        body: '## Key numbers\n\n- Revenue is up **12%**\n- 48 new clients\n- Support replies in 2 hours\n\nShow the chart by region first.',
      },
      {
        title: 'November report',
        body: '## Plan\n\n- [x] Export data from the CRM\n- [ ] Build the charts\n\nDue on **Friday**.',
      },
    ],
  },
  {
    title: 'Uni',
    color: '#178668',
    tasks: [{ title: 'Physics lecture', date: '2026-12-01', start: at(16, 30), end: at(18) }],
    notes: [{ title: 'Exam topics', body: 'Waves, optics, thermodynamics' }],
  },
  {
    title: 'Personal',
    color: '#8a61e5',
    tasks: [
      { title: 'Guitar lesson', start: at(16, 45), end: at(18) },
      { title: 'Book a dentist visit', date: null },
    ],
    notes: [{ title: 'Holiday gifts', body: 'Mom: a scarf' }],
  },
];

/** What the scenario types and clicks. The titles must match the boards above. */
export const actions = {
  /** Overlaps two tasks of other boards, so it joins their stack. */
  quickTask: { text: 'Lab report today 16:00-17:45 #Uni', title: 'Lab report' },
  openNote: 'November report',
  noteLine: 'Build the charts',
  noteTask: { title: 'Review draft', time: '18:00-19:00' },
  clippedEvent: 'Quarterly report',
  repeatingTask: { title: 'Evening walk', start: '18:30', repeat: 'daily' },
  otherBoard: 'Uni',
};
