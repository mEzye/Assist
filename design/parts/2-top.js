part({ title: 'Верхні кнопки', note: 'У малому вікні значки ховаються в три крапки.', css: `
.two{display:grid;grid-template-columns:1fr 250px;gap:12px}.scene{height:150px}.nm{position:absolute;left:22px;top:15px;color:var(--mut);font-size:14px;font-weight:650}.top{position:absolute;right:13px;top:6px}.fake{padding:13px 15px;font-size:14px;font-weight:700;top:52px;bottom:-20px}
@media(max-width:600px){.two{grid-template-columns:1fr}}`,
html: (() => {
  const all = icon('find', 'Пошук') + cell('EN', { name: 'Мова' }) + icon('sun', 'Тема') + icon('tune', 'Налаштування') + cell('EX', { name: 'Акаунт' });
  return `<div class="two"><div class="scene"><span class="nm">Daily</span><div class="fake" style="left:12px;width:22%">Погода</div><div class="fake" style="left:calc(22% + 20px);right:calc(26% + 20px)">Сьогодні</div><div class="fake" style="right:12px;width:26%">Нотатки дня</div><div class="top" data-ice="group" data-hover>${all}</div></div><div class="scene"><span class="nm">Daily</span><div class="fake" style="left:12px;right:12px">Сьогодні</div><div class="top" data-ice="group" data-dots>${all}</div></div></div>`;
})() });
