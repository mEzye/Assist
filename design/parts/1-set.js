part({ title: 'Кнопки', note: 'Один стиль на весь інтерфейс. Перемкни форму, і зміниться все нижче.', css: `
.box{border:1px solid var(--line);border-radius:20px;background:var(--paper);transition:background .25s,border-color .25s}.r{display:grid;grid-template-columns:200px 1fr;gap:6px 20px;align-items:center;padding:13px 16px;border-top:1px solid var(--line)}.r:first-child{border:0}
.r b{display:block;font-size:13.5px;font-weight:650}.r small{display:block;color:var(--mut);font-size:12px;line-height:1.35;margin-top:2px}.x{display:flex;flex-wrap:wrap;gap:12px 18px;align-items:center;min-width:0}.lab{display:flex;gap:10px;align-items:center}
.bd{position:relative;height:200px;margin-top:10px;border:1px solid var(--line);border-radius:14px;background:var(--bg);transition:background .25s}.full{display:block}.at{position:absolute;display:flex;align-items:center;gap:8px}.at em{font-style:normal;font-size:12px;color:var(--mut)}.tl{left:10px;top:10px}.tr{right:10px;top:10px;flex-direction:row-reverse}.ml{left:10px;bottom:12px}.mr{right:10px;bottom:12px;flex-direction:row-reverse}.bc{left:50%;bottom:10px;translate:-50% 0;flex-direction:column-reverse;gap:4px}
@media(max-width:560px){.r{grid-template-columns:1fr;gap:10px}}`,
html: (() => {
  const row = (t, d, x) => `<div class="r"><div><b>${t}</b><small>${d}</small></div><div class="x">${x}</div></div>`;
  const side = (c, n, from, x) => `<div class="at ${c}"><div data-ice="group" data-size="s" data-hover data-from="${from}" ${/top|bottom/.test(from) ? 'data-column' : ''}>${x}</div><em>${n}</em></div>`;
  const three = icon('find', 'Пошук') + icon('plus', 'Додати') + icon('dots', 'Ще');
  return `<div class="box">${row('Налаштування', 'Форма для всіх кнопок і тема.', `<div data-ice="pick" id="shape">${cell('Круглі', { cls: 'txt', at: ON })}${cell('Квадратні', { cls: 'txt', at: OFF })}</div><div data-ice="pick" id="theme">${cell(ic('moon') + 'Темна', { cls: 'txt', at: ON })}${cell(ic('sun') + 'Світла', { cls: 'txt', at: OFF })}</div>`)}
  ${row('Свій стиль однієї кнопки', 'Ці дві не слухають налаштувань, тому стоять окремо.', one('Завжди кругла', { at: 'data-shape="round"' }) + one('Завжди квадратна', { at: 'data-shape="square"' }))}
  <div class="r full"><b>Сторона</b><small>Лід виїжджає від того краю, біля якого стоять кнопки.</small><div class="bd">${side('tl', 'зліва', 'left', three)}${side('tr', 'справа', 'right', three)}${side('ml', 'згори', 'top', icon('pen', 'Редагувати') + icon('copy', 'Дублювати') + icon('trash', 'Видалити'))}${side('mr', 'знизу', 'bottom', icon('home', 'Дошка') + icon('calendar', 'День') + icon('clock', 'Час'))}${side('bc', 'із середини', 'center', icon('bold', 'Жирний') + icon('ital', 'Курсив') + icon('strike', 'Закреслений') + icon('list', 'Список'))}</div></div>
  ${row('Увімкнені значки', 'Увімкнене лишається окремим шматком.', `<div data-ice="many">${icon('bold', 'Жирний', { at: ON })}${icon('ital', 'Курсив', { at: OFF })}${icon('strike', 'Закреслений', { at: OFF })}${icon('list', 'Список', { at: OFF })}</div>`)}
  ${row('Одна кнопка', 'Завжди ціла.', one('Нова дошка', { n: 'plus' }))}
  ${row('Кнопки поряд', 'Завжди одна група: світло переїжджає і під головну.', `<div data-ice="group">${cell('Відкрити', { cls: 'txt' })}${cell('Дублювати', { cls: 'txt' })}${cell('Недоступна', { cls: 'txt', at: 'disabled' })}${cell('Створити', { cls: 'txt cta' })}</div>`)}
  ${row('Видалення', 'Питає на місці.', `<div data-ice="ask">${cell(ic('trash') + '<span>Видалити</span>', { cls: 'txt bad' })}${cell('Ні', { cls: 'txt no' })}</div>`)}
  ${row('Вибір одного', 'Вибране переїжджає.', `<div data-ice="pick">${cell('День', { cls: 'txt', at: ON })}${cell('Тиждень', { cls: 'txt', at: OFF })}${cell('Місяць', { cls: 'txt', at: OFF })}</div>`)}
  ${row('Перемикач', 'Увімкнути чи вимкнути.', `<label class="lab"><button data-ice="switch" role="switch" aria-checked="true" aria-label="Розмиття руху"><span class="c"></span><span class="c"></span></button>Розмиття руху</label>`)}
  ${row('Меню', 'Завжди квадратне.', `<div data-ice="menu" data-solid style="width:212px">${cell(ic('pen') + 'Перейменувати')}${cell(ic('copy') + 'Дублювати')}${cell(ic('trash') + 'Видалити', { cls: 'bad' })}</div>`)}</div>`;
})(),
run(root) {
  root.getElementById('shape').addEventListener('pick', (e) => shape(e.detail ? 'square' : 'round'));
  root.querySelector('[data-ice=switch]').addEventListener('pick', (e) => blur(e.detail));
  root.getElementById('theme').addEventListener('pick', (e) => theme(e.detail === 1));
} });
