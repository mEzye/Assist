import type { Stage } from './stage';
import { account, actions, homeBoard } from './content';

/** The recorded steps, in order. Pauses are in milliseconds and set the pace of the GIF. */
export async function scenario({ page, click, moveTo, type, pause }: Stage) {
  // Only the board on screen: the app keeps hidden still copies of boards, which match the same selectors.
  const board = page.locator('.workspace:not([data-board-copy]) .widget-grid');
  const timeline = board.locator('.timeline');
  const notes = board.locator('.notes-panel');
  // By its title: a card's hidden text also names the tasks it overlaps.
  const taskCard = (title: string) => timeline.locator('.time-task', {
    has: page.locator('.time-task-title', { hasText: title }),
  });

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

  // Quick add: one line of text becomes a task that joins a stack
  const palette = page.locator('.palette');
  await click(page.locator('.workspace-actions button').first());
  await palette.waitFor();
  await pause(350);
  await type(actions.quickTask.text, 60);
  await pause(700);
  await page.keyboard.press('Enter');
  await palette.waitFor({ state: 'detached' });
  await pause(900);

  // Unfold the stack of overlapping tasks. The next click outside the timeline folds it
  await click(taskCard(actions.quickTask.title));
  await pause(1300);
  await click(page.locator('.toast button').last()); // close the message about the overlap
  await pause(350);

  // `@` in a note opens the name and date fields; the finished line is a task on the timeline
  await click(notes.locator('.note-row', { hasText: actions.openNote }));
  const line = notes.locator('.cm-line', { hasText: actions.noteLine });
  await line.waitFor();
  await pause(450);
  await click(line, { x: 0.9 }); // past the text, so the cursor goes to its end
  await page.keyboard.press('Enter'); // the editor continues the checklist by itself
  await pause(250);
  await page.keyboard.type('@');
  const fields = notes.locator('.note-fields');
  await fields.waitFor();
  await pause(450);
  await type(actions.noteTask.title, 65);
  await page.keyboard.press('Enter');
  await pause(300);
  await click(fields.locator('.note-fields-choices button').first()); // today
  await pause(300);
  await type(' ' + actions.noteTask.time, 70);
  await pause(400);
  await page.keyboard.press('Enter');
  await taskCard(actions.noteTask.title).waitFor();
  await pause(900);
  await click(notes.locator('.notes-back'));
  await pause(400);

  // The paperclip on an event opens its note
  const event = taskCard(actions.clippedEvent);
  await moveTo(event);
  await pause(120);
  const clip = event.locator('xpath=following-sibling::*[1]'); // the clip follows its card
  await moveTo(clip); // it lifts under the pointer
  await pause(150);
  await click(clip);
  await notes.locator('.cm-line').first().waitFor();
  await pause(1100);
  await click(notes.locator('.notes-back'));
  await pause(200);

  // Add a repeating task and find it on the next day
  const form = page.locator('.modal');
  await click(timeline.locator('.panel-head .icon-button').last());
  await pause(350);
  await type(actions.repeatingTask.title, 65);
  // The native lists are not part of the page, so they are never recorded.
  const choose = async (value: string) => {
    const list = form.locator('select', { has: page.locator(`option[value="${value}"]`) });
    await moveTo(list);
    await list.selectOption(value);
    await pause(300);
  };
  await choose('point');
  await form.locator('[name=start]').fill(actions.repeatingTask.start);
  await pause(250);
  await choose(actions.repeatingTask.repeat);
  await click(form.locator('[type=submit]'));
  await form.waitFor({ state: 'detached' });
  const nextDay = timeline.locator('.panel-head .icon-button').nth(1);
  await moveTo(nextDay);
  await pause(700);
  await click(nextDay);
  await pause(1100);
  await click(timeline.locator('.now-button'));
  await pause(500);

  // Switch boards and come back
  const switchTo = async (title: string) => {
    await moveTo(page.locator('.board-switcher'));
    const tab = page.locator('.board-scroll > button', { hasText: title });
    await tab.waitFor();
    await pause(350);
    await click(tab);
    await moveTo({ x: 550, y: 480 });
    await pause(400);
  };
  await switchTo(actions.otherBoard);
  await switchTo(homeBoard);

  // Switch the theme, both ways
  for (let i = 0; i < 2; i++) {
    await click(page.locator('.theme-toggle'));
    await pause(750);
  }
}
