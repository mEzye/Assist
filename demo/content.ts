// Everything the demo shows and types. Times are minutes from midnight, see `at`.
const at = (hour: number, minute = 0) => hour * 60 + minute;

/** The clock in the page is frozen here, so every recording looks the same. */
export const now = { date: '2026-11-30', time: '15:42' };

export const account = { name: 'Alex', email: 'alex@example.com', password: 'demo-password' };

type DemoTask = { title: string; date?: null; start?: number; end?: number; done?: boolean };
type DemoNote = { title: string; body: string };
type DemoBoard = { title: string; color: string; tasks: DemoTask[]; notes: DemoNote[] };

// A task without `start` lasts all day, one without `end` is a point in time, `date: null` goes to "No date".
export const boards: DemoBoard[] = [
  {
    title: 'Work',
    color: '#2865f6',
    tasks: [
      { title: 'Send the November report' },
      { title: 'Weekly planning', start: at(13), end: at(14, 30), done: true },
      { title: 'Quarterly report', start: at(14), end: at(16, 30) },
      { title: 'Call the client', start: at(15, 45) },
      { title: 'Team sync', start: at(16, 45), end: at(17, 45) },
      { title: 'Update docs', start: at(18), end: at(19) },
      { title: 'Book a dentist visit', date: null },
    ],
    notes: [
      { title: 'Personal', body: 'Pay the utility bills' },
      { title: 'Meeting notes', body: 'New KPIs for the team' },
      {
        title: 'November report',
        body: '## Plan\n\n- [x] Export data from the CRM\n- [ ] Build the charts\n- [ ] Write the summary\n\nDue on **Friday**.',
      },
    ],
  },
  {
    title: 'Personal',
    color: '#8a61e5',
    tasks: [
      { title: 'Buy groceries', start: at(18, 30) },
      { title: 'Gym', start: at(19, 30), end: at(21) },
    ],
    notes: [{ title: 'Holiday gifts', body: 'Mom: a scarf' }],
  },
  { title: 'Projects', color: '#178668', tasks: [], notes: [] },
];

/** What the scenario types and clicks. The titles must match the boards above. */
export const actions = {
  newTask: { title: 'Accounting report', start: '15:20', end: '16:10' },
  completeTask: 'Send the November report',
  openNote: 'November report',
  noteLine: 'Write the summary',
  noteAddition: '- [ ] Agree with finance',
  otherBoard: 'Personal',
};
