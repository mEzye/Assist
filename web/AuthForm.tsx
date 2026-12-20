import { useState } from 'react';
import type { FormEvent } from 'react';
import { api } from './model';
import type { Session } from './model';
import { minimumPasswordLength } from '../shared/passwordPolicy';
import { useT } from './i18n';

export function AuthForm({ googleEnabled, onLogin }: {
  googleEnabled: boolean;
  onLogin: (session: Session) => void;
}) {
  const t = useT();
  const [registration, setRegistration] = useState(false);
  const [email, setEmail] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const action = registration ? t('auth.action.register') : t('auth.action.signIn');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setError('');
    setPending(true);
    try {
      const session = await api<Session>(registration ? '/auth/register' : '/auth/login', 'POST', data);
      onLogin(session);
    } catch (error) {
      setError(error instanceof Error ? error.message : registration ? t('auth.error.register') : t('auth.error.signIn'));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <h1>{registration ? t('auth.heading.register') : t('auth.heading.signIn')}</h1>
      <form className="form login-form" key={String(registration)} method="post" onSubmit={(event) => void submit(event)}>
        {registration && (
          <label>
            {t('auth.field.name')}
            <input name="name" autoComplete="name" maxLength={80} disabled={pending} />
          </label>
        )}
        <label>
          {t('auth.field.email')}
          <input
            type="email" name="email" autoComplete="username" maxLength={254} required
            value={email} onChange={(event) => setEmail(event.target.value)} disabled={pending}
          />
        </label>
        <label>
          {t('auth.field.password')}
          <input
            name="password" type="password" autoComplete={registration ? 'new-password' : 'current-password'}
            required minLength={registration ? minimumPasswordLength : undefined} maxLength={256} disabled={pending}
            aria-describedby={registration ? 'register-password-help' : undefined}
          />
          {registration && <small id="register-password-help" className="muted">{t('auth.passwordHelp', { count: minimumPasswordLength })}</small>}
        </label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <button className="button primary" type="submit" disabled={pending} aria-busy={pending}>
          {pending ? registration ? t('auth.progress.register') : t('auth.progress.signIn') : action}
        </button>
      </form>
      {googleEnabled && <a className="button subtle login-alternative" href="/auth/google">{t('auth.google')}</a>}
      <button type="button" className="login-switch" disabled={pending} onClick={() => {
        setRegistration(!registration);
        setError('');
      }}>
        {registration ? t('auth.action.signIn') : t('auth.action.register')}
      </button>
    </>
  );
}
