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
/** A field of an item that names a file of `demo/pictures`. */
export type DemoPicture = { picture: string };
type DemoWidget = {
  /** The id of a standard widget, or the name of one of `templates`. */
  template: string;
  title?: string;
  settings?: Record<string, unknown>;
  items?: Record<string, string | boolean | DemoPicture>[];
};
/** Places of widgets as the app keeps them; a leaf is the `template` of a widget of the board. */
export type DemoTiles = string | { axis: 'x' | 'y'; ratio: number; first: DemoTiles; second: DemoTiles };
type DemoBoard = {
  title: string; color: string; tasks: DemoTask[]; notes: DemoNote[];
  /** A board of widgets has no timeline and no notes of its own. */
  widgets?: DemoWidget[];
  tiles?: DemoTiles;
};

export const templates = [
  {
    name: 'Films',
    fields: { poster: 'image', title: 'text', seen: 'check' },
    labels: { poster: 'Poster', title: 'Title', seen: 'Seen' },
    view: { type: 'grid', show: ['poster', 'title', 'seen'], ratio: 'portrait' },
  },
];

/** What the weather widget shows: answered in the browser, so that no recording asks the internet. */
export const weather = {
  name: 'Oslo',
  now: { temperature: 4, feels: 1, wind: 12, code: 2, day: true },
  hours: [
    { hour: 16, temperature: 4, code: 2, day: false }, { hour: 18, temperature: 3, code: 2, day: false },
    { hour: 21, temperature: 1, code: 3, day: false },
  ],
  tomorrow: { min: 0, max: 5, code: 61 },
};

const book = (picture: string, caption: string) => ({ photo: { picture }, caption });
const film = (picture: string, title: string, seen: boolean) => ({ poster: { picture }, title, seen });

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
      { title: 'Team sync', start: at(16, 15), end: at(17, 30), clippedNote: 'Meeting notes' },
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
  {
    title: 'Hobby',
    color: '#d6457f',
    tasks: [],
    notes: [],
    widgets: [
      {
        template: 'pictures',
        title: 'Books',
        items: [
          book('dune', 'Dune'), book('city', 'The City'), book('solaris', 'Solaris'),
          book('hobbit', 'The Hobbit'), book('emma', 'Emma'), book('walden', 'Walden'),
        ],
      },
      {
        template: 'Films',
        items: [
          film('arrival', 'Arrival', true), film('spirited', 'Spirited Away', true),
          film('runner', 'Blade Runner 2049', false), film('stalker', 'Stalker', false),
        ],
      },
      {
        template: 'ideas',
        items: [
          { text: 'Film the first snow on the old camera' },
          { text: 'Learn one song all the way through' },
          { text: 'A shelf for the books by the window' },
          { text: 'Ask Sam about the climbing gym' },
        ],
      },
    ],
    tiles: {
      axis: 'x', ratio: 0.72,
      first: { axis: 'y', ratio: 0.5, first: 'pictures', second: 'Films' },
      second: 'ideas',
    },
  },
  {
    title: 'Daily',
    color: '#e48749',
    tasks: [],
    notes: [],
    widgets: [{ template: 'weather', settings: { place: weather.name } }, { template: 'today' }, { template: 'dayNotes' }],
    // As the new board form lays out its Daily set.
    tiles: { axis: 'x', ratio: 0.24, first: 'weather', second: { axis: 'x', ratio: 0.64, first: 'today', second: 'dayNotes' } },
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
