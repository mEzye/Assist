// Strings of the components outside web/main.tsx, web/model.ts and shared/googleAuth.ts.
// Keys: `area.name`. `uk` must list every key of `en`.
export const en = {
  // web/AuthForm.tsx
  'auth.heading.signIn': 'Sign in',
  'auth.heading.register': 'Create account',
  'auth.action.signIn': 'Sign in',
  'auth.action.register': 'Create account',
  'auth.progress.signIn': 'Signing in…',
  'auth.progress.register': 'Creating account…',
  'auth.field.name': 'Name',
  'auth.field.email': 'Email',
  'auth.field.password': 'Password',
  'auth.passwordHelp': 'At least {count} characters',
  'auth.error.signIn': 'Could not sign in.',
  'auth.error.register': 'Could not create the account.',
  'auth.google': 'Sign in with Google',

  // web/NoteSheet.tsx, web/NotePreview.tsx, web/LiveNoteEditor.tsx
  'note.titleLabel': 'Note title',
  'note.conflict': 'The note changed in another window or in Obsidian. Your local changes are still in the editor.',
  'note.saveCopy': 'Save a copy',
  'note.titleRequired': 'The note needs a title to be saved.',
  'note.saveFailed': 'Could not save the note.',
  'note.retrySave': 'Retry saving',
  'note.previewLoading': 'Loading preview…',
  'note.rename': 'Rename note',
  'note.schedule': 'Schedule',
  'note.insertTask': 'Insert task',
  'note.markdownPreview': 'Markdown preview',
  'note.delete': 'Delete note',
  'note.formatting': 'Note formatting',
  'note.bold': 'Bold text',
  'note.italic': 'Italic',
  'note.list': 'List',
  'note.checklist': 'Checklist',
  'note.markdownSource': 'Markdown source',
  'note.actions': 'Note actions',
  'note.listItem': 'Note list item',
  'note.editorLabel': 'Note text in Markdown',
  'note.taskUnavailable': 'Task unavailable',
  'note.empty': 'Empty note',

  // web/Timeline.tsx
  'timeline.title': 'Schedule',
  'timeline.label': 'Timeline',
  'timeline.scale': 'Timeline',
  'timeline.collapse': 'Collapse schedule',
  'timeline.previousDay': 'Previous day',
  'timeline.nextDay': 'Next day',
  'timeline.now': 'Now',
  'timeline.nowAria': 'Return to the current time',
  'timeline.newTask': 'New task',
  'timeline.markUndone': 'Mark as not done',
  'timeline.markDone': 'Mark as done',
  'timeline.allDay': 'All day',
  'timeline.noTime': 'No time',
  'timeline.noTasks': 'No tasks',
  'timeline.noDate': 'No date',

  // web/ThemeToggle.tsx
  'theme.toLight': 'Switch to light theme',
  'theme.toDark': 'Switch to dark theme',

  // web/TileDivider.tsx
  'tile.resize': 'Resize widgets',

  // web/WidgetCollapseStrip.tsx
  'widget.collapseHint': 'Double-click or flick left to collapse the widget',

  // web/Loader.tsx
  'loader.label': 'Loading',

  // web/model.ts
  'api.offline': 'No connection to the server.',
  'api.serverError': 'Server error.',
  'api.failed': 'The request failed.',
};

export const uk: Record<keyof typeof en, string> = {
  'auth.heading.signIn': 'Вхід',
  'auth.heading.register': 'Реєстрація',
  'auth.action.signIn': 'Увійти',
  'auth.action.register': 'Створити акаунт',
  'auth.progress.signIn': 'Вхід…',
  'auth.progress.register': 'Створення акаунта…',
  'auth.field.name': 'Ім’я',
  'auth.field.email': 'Електронна пошта',
  'auth.field.password': 'Пароль',
  'auth.passwordHelp': 'Від {count} символів',
  'auth.error.signIn': 'Не вдалося увійти.',
  'auth.error.register': 'Не вдалося створити акаунт.',
  'auth.google': 'Увійти через Google',

  'note.titleLabel': 'Назва замітки',
  'note.conflict': 'Замітка змінилася в іншому вікні або в Obsidian. Локальні зміни залишилися в редакторі.',
  'note.saveCopy': 'Зберегти копію',
  'note.titleRequired': 'Для збереження замітки потрібна назва.',
  'note.saveFailed': 'Не вдалося зберегти замітку.',
  'note.retrySave': 'Повторити збереження',
  'note.previewLoading': 'Завантаження перегляду…',
  'note.rename': 'Змінити назву замітки',
  'note.schedule': 'Розклад',
  'note.insertTask': 'Вставити завдання',
  'note.markdownPreview': 'Перегляд Markdown',
  'note.delete': 'Видалити замітку',
  'note.formatting': 'Форматування замітки',
  'note.bold': 'Жирний текст',
  'note.italic': 'Курсив',
  'note.list': 'Список',
  'note.checklist': 'Список із прапорцями',
  'note.markdownSource': 'Розмітка Markdown',
  'note.actions': 'Дії із заміткою',
  'note.listItem': 'Пункт списку замітки',
  'note.editorLabel': 'Текст замітки в Markdown',
  'note.taskUnavailable': 'Завдання недоступне',
  'note.empty': 'Порожня замітка',

  'timeline.title': 'Розклад дня',
  'timeline.label': 'Таймлайн',
  'timeline.scale': 'Часова шкала',
  'timeline.collapse': 'Згорнути розклад',
  'timeline.previousDay': 'Попередній день',
  'timeline.nextDay': 'Наступний день',
  'timeline.now': 'Зараз',
  'timeline.nowAria': 'Повернутися до поточного часу',
  'timeline.newTask': 'Нове завдання',
  'timeline.markUndone': 'Позначити невиконаним',
  'timeline.markDone': 'Позначити виконаним',
  'timeline.allDay': 'На весь день',
  'timeline.noTime': 'Без часу',
  'timeline.noTasks': 'Немає завдань',
  'timeline.noDate': 'Без дати',

  'theme.toLight': 'Увімкнути світлу тему',
  'theme.toDark': 'Увімкнути темну тему',

  'tile.resize': 'Змінити розміри віджетів',

  'widget.collapseHint': 'Подвійне натискання або кидок уліво згортає віджет',

  'loader.label': 'Завантаження',

  'api.offline': "Немає з'єднання із сервером.",
  'api.serverError': 'Помилка сервера.',
  'api.failed': 'Запит не виконано.',
};
