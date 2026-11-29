import { useState } from 'react';
import type { FormEvent } from 'react';
import { api } from './model';
import type { Session } from './model';
import { minimumPasswordLength } from '../shared/passwordPolicy';

export function AuthForm({ googleEnabled, onLogin }: {
  googleEnabled: boolean;
  onLogin: (session: Session) => void;
}) {
  const [registration, setRegistration] = useState(false);
  const [email, setEmail] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const action = registration ? 'Створити акаунт' : 'Увійти';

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
      setError(error instanceof Error ? error.message : registration ? 'Не вдалося створити акаунт.' : 'Не вдалося увійти.');
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <h1>{registration ? 'Реєстрація' : 'Вхід'}</h1>
      <form className="form login-form" key={String(registration)} method="post" onSubmit={(event) => void submit(event)}>
        {registration && (
          <label>
            Ім’я
            <input name="name" autoComplete="name" maxLength={80} disabled={pending} />
          </label>
        )}
        <label>
          Електронна пошта
          <input
            type="email" name="email" autoComplete="username" maxLength={254} required
            value={email} onChange={(event) => setEmail(event.target.value)} disabled={pending}
          />
        </label>
        <label>
          Пароль
          <input
            name="password" type="password" autoComplete={registration ? 'new-password' : 'current-password'}
            required minLength={registration ? minimumPasswordLength : undefined} maxLength={256} disabled={pending}
            aria-describedby={registration ? 'register-password-help' : undefined}
          />
          {registration && <small id="register-password-help" className="muted">Від {minimumPasswordLength} символів</small>}
        </label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <button className="button primary" type="submit" disabled={pending} aria-busy={pending}>
          {pending ? registration ? 'Створення акаунта…' : 'Вхід…' : action}
        </button>
      </form>
      {googleEnabled && <a className="button subtle login-alternative" href="/auth/google">Увійти через Google</a>}
      <button type="button" className="login-switch" disabled={pending} onClick={() => {
        setRegistration(!registration);
        setError('');
      }}>
        {registration ? 'Увійти' : 'Створити акаунт'}
      </button>
    </>
  );
}
