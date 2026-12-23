import type { Stage } from './stage';
import { account, actions, boards } from './content';

/** The recorded steps, in order. Pauses are in milliseconds and set the pace of the GIF. */
export async function scenario({ page, click, moveTo, type, pause, doubleClick }: Stage) {
  const timeline = page.locator('.widget-grid .timeline');
  const notes = page.locator('.widget-grid .notes-panel');

  // Sign in and watch the loader
  await pause(500);
  await click(page.locator('[name=email]'));
  await type(account.email, 55);
  await click(page.locator('[name=password]'));
  await type(account.password, 45);
  await click(page.locator('.login-form [type=submit]'));
  await timeline.waitFor();
  await page.locator('.loader').waitFor({ state: 'detached' });
  await pause(600);

  // Add a task
  const form = page.locator('.modal');
  await click(timeline.locator('.panel-head .icon-button').last());
  await pause(400);
  await type(actions.newTask.title);
  await pause(250);
  const kind = form.locator('select');
  await moveTo(kind);
  await kind.selectOption('range'); // the native list is not part of the page, so it is never recorded
  await pause(250);
  await form.locator('[name=start]').fill(actions.newTask.start);
  await pause(250);
  await form.locator('[name=end]').fill(actions.newTask.end);
  await pause(250);
  await click(form.locator('[type=submit]'));
  await form.waitFor({ state: 'detached' });
  await pause(700);

  // Complete an all-day task
  await click(page.locator('.day-task', { hasText: actions.completeTask }).locator('.checkbox'));
  await pause(700);

  // Edit a note
  await click(notes.locator('.note-row', { hasText: actions.openNote }));
  const line = notes.locator('.cm-line', { hasText: actions.noteLine });
  await line.waitFor();
  await pause(500);
  await click(line, { x: 0.6 });
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  // The editor continues the checklist by itself, so replace the prefix it adds.
  await page.keyboard.press('Shift+Home');
  await type(actions.noteAddition, 70);
  await page.keyboard.press('ArrowDown'); // leaving the line turns the Markdown into a checkbox
  await pause(700);
  await click(notes.locator('.notes-back'));
  await pause(700);

  // Collapse the timeline, preview it from the dock, restore it
  await doubleClick(timeline.locator('.collapse-widget'));
  const dock = page.locator('.dock-item');
  await dock.waitFor();
  await pause(500);
  await moveTo(dock);
  await pause(900);
  await click(dock);
  await pause(400);

  // Switch boards and come back
  const switchTo = async (title: string) => {
    await moveTo(page.locator('.board-switcher'));
    const tab = page.locator('.board-scroll button', { hasText: title });
    await tab.waitFor();
    await pause(350);
    await click(tab);
    await moveTo({ x: 550, y: 480 });
    await pause(400);
  };
  await switchTo(actions.otherBoard);
  await switchTo(boards[0].title);

  // Switch the language and the theme, both ways
  for (const button of ['.lang-toggle', '.theme-toggle']) {
    await click(page.locator(button));
    await pause(750);
    await click(page.locator(button));
    await pause(700);
  }
}
