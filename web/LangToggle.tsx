import { setLang, useLang, useT } from './i18n';

export function LangToggle() {
  const lang = useLang();
  const t = useT();
  return (
    <button
      type="button"
      className="ice-cell"
      aria-label={t('lang.switch')}
      title={t('lang.switch')}
      onClick={() => setLang(lang === 'en' ? 'uk' : 'en')}
    >
      {t('lang.short')}
    </button>
  );
}
