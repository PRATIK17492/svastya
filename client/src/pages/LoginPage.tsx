import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, Leaf, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useConfig } from '../contexts/ConfigContext';
import { useSettings } from '../contexts/SettingsContext';
import { Badge, Button, Card, InfoNote, Input } from '../components/ui';
import { LanguageSelect } from '../components/LanguageSelect';

type Mode = 'signin' | 'signup' | 'reset';

function friendlyAuthError(code: string | undefined, t: (key: never) => string): string {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return t('auth.errorInvalidCredentials' as never);
    case 'auth/email-already-in-use':
      return t('auth.errorEmailInUse' as never);
    case 'auth/weak-password':
      return t('auth.errorWeakPassword' as never);
    case 'auth/invalid-email':
      return t('auth.errorInvalidEmail' as never);
    case 'auth/too-many-requests':
      return t('auth.errorTooMany' as never);
    default:
      return t('auth.errorGeneric' as never);
  }
}

export function LoginPage() {
  const { t } = useSettings();
  const { user, firebaseAvailable, signIn, signUp, resetPassword, continueAsGuest } = useAuth();
  const { config } = useConfig();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (user) navigate('/dashboard', { replace: true });
  }, [user, navigate]);

  const reset = () => {
    setError(null);
    setNotice(null);
  };

  const guest = () => {
    try {
      continueAsGuest();
      navigate('/dashboard');
    } catch (guestError) {
      setError(guestError instanceof Error ? guestError.message : t('auth.errorGuest'));
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    reset();
    if (mode === 'signup') {
      if (password.length < 8) {
        setError(t('auth.passwordHint'));
        return;
      }
      if (password !== confirmPassword) {
        setError(t('auth.confirmPassword'));
        return;
      }
    }
    setBusy(true);
    try {
      if (mode === 'signin') {
        await signIn(email, password);
      } else if (mode === 'signup') {
        await signUp(email, password, name);
      } else {
        await resetPassword(email);
        setNotice(t('auth.resetSent'));
        setMode('signin');
      }
    } catch (authError) {
      const code = (authError as { code?: string }).code;
      setError(friendlyAuthError(code, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-[1.05fr_0.95fr]">
      <div className="hero-wash relative hidden flex-col justify-between overflow-hidden border-r border-brand-100 p-10 lg:flex">
        <Link to="/" className="inline-flex items-center gap-2.5">
          <img src="/logo.svg" alt="" className="h-10 w-10" />
          <span>
            <span className="block text-xl font-bold leading-none text-ink-950">{t('brand.name')}</span>
            <span className="mt-1 block text-[11px] font-medium text-ink-500">{t('brand.tagline')}</span>
          </span>
        </Link>
        <div className="max-w-lg">
          <Badge tone="brand" className="bg-white/80">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {t('landing.badge')}
          </Badge>
          <h1 className="mt-5 text-balance text-4xl font-bold leading-tight text-ink-950">{t('landing.title')} {t('landing.titleAccent')}</h1>
          <p className="mt-4 text-base leading-relaxed text-ink-600">{t('landing.subtitle')}</p>
          <ul className="mt-6 space-y-3">
            {[t('landing.traditionPoint1'), t('landing.privacyPoint1'), t('landing.privacyPoint2')].map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-sm text-ink-700">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-800">
                  <Check className="h-3 w-3" aria-hidden="true" />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>
        <Card className="max-w-md bg-white/75 p-4">
          <p className="flex items-center gap-2 text-sm font-bold text-ink-900">
            <ShieldCheck className="h-4 w-4 text-brand-700" aria-hidden="true" />
            {t('auth.secureNote')}
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-600">{t('landing.footerDisclaimer')}</p>
        </Card>
      </div>

      <div className="flex flex-col">
        <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3 lg:border-0">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-semibold text-ink-700 hover:text-brand-700">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t('nav.backHome')}
          </Link>
          <LanguageSelect />
        </div>

        <div className="flex flex-1 items-center justify-center px-4 py-8 sm:px-8">
          <div className="w-full max-w-md">
            <div className="mb-6 flex items-center gap-2.5 lg:hidden">
              <img src="/logo.svg" alt="" className="h-10 w-10" />
              <div>
                <p className="text-lg font-bold leading-none text-ink-950">{t('brand.name')}</p>
                <p className="mt-0.5 text-[10px] text-ink-500">{t('brand.tagline')}</p>
              </div>
            </div>

            <h1 className="text-2xl font-bold text-ink-950 sm:text-3xl">
              {mode === 'signup' ? t('auth.signupTitle') : mode === 'reset' ? t('auth.resetTitle') : t('auth.loginTitle')}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-600">
              {mode === 'signup' ? t('auth.signupSubtitle') : mode === 'reset' ? t('auth.resetSubtitle') : t('auth.loginSubtitle')}
            </p>

            {!firebaseAvailable ? (
              <InfoNote tone="warning" title={t('auth.firebaseMissingTitle')} className="mt-5">
                {t('auth.firebaseMissingText')}
              </InfoNote>
            ) : null}

            {firebaseAvailable && config?.capabilities.firebaseClient && !config.capabilities.firebaseAdmin ? (
              <InfoNote tone="warning" title={t('config.adminTitle')} className="mt-5">
                {t('config.adminText')}
              </InfoNote>
            ) : null}

            {notice ? <InfoNote tone="success" className="mt-5">{notice}</InfoNote> : null}
            {error ? <InfoNote tone="warning" className="mt-5">{error}</InfoNote> : null}

            {firebaseAvailable ? (
              <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-4">
                {mode === 'signup' ? (
                  <Input
                    label={t('auth.displayName')}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    autoComplete="name"
                    placeholder="Your name"
                    maxLength={80}
                  />
                ) : null}
                <Input
                  label={t('auth.email')}
                  type="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  inputMode="email"
                  placeholder="you@example.com"
                />
                {mode !== 'reset' ? (
                  <Input
                    label={t('auth.password')}
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    hint={mode === 'signup' ? t('auth.passwordHint') : undefined}
                  />
                ) : null}
                {mode === 'signup' ? (
                  <Input
                    label={t('auth.confirmPassword')}
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    autoComplete="new-password"
                  />
                ) : null}

                <Button type="submit" className="w-full" loading={busy}>
                  {busy
                    ? mode === 'signup'
                      ? t('auth.creating')
                      : mode === 'signin'
                        ? t('auth.signingIn')
                        : t('auth.sendReset')
                    : mode === 'signup'
                      ? t('auth.createAccount')
                      : mode === 'signin'
                        ? t('auth.signIn')
                        : t('auth.sendReset')}
                </Button>

                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  {mode === 'signin' ? (
                    <>
                      <button type="button" onClick={() => { setMode('reset'); reset(); }} className="font-semibold text-brand-700 hover:underline">
                        {t('auth.resetPassword')}
                      </button>
                      <button type="button" onClick={() => { setMode('signup'); reset(); }} className="font-semibold text-ink-700 hover:underline">
                        {t('auth.noAccount')} {t('auth.createInstead')}
                      </button>
                    </>
                  ) : (
                    <button type="button" onClick={() => { setMode('signin'); reset(); }} className="font-semibold text-brand-700 hover:underline">
                      {t('auth.backToLogin')}
                    </button>
                  )}
                </div>
              </form>
            ) : null}

            <div className="my-6 flex items-center gap-3">
              <span className="h-px flex-1 bg-ink-100" />
              <span className="text-xs font-medium uppercase tracking-wide text-ink-400">{t('auth.or')}</span>
              <span className="h-px flex-1 bg-ink-100" />
            </div>

            <Card className="border-brand-100 bg-brand-50/60 p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-brand-700 shadow-sm">
                  <Leaf className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-ink-950">{t('auth.guestTitle')}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-ink-600">{t('auth.guestSubtitle')}</p>
                  <Button variant="outline" size="sm" className="mt-3 bg-white" onClick={guest}>
                    {t('auth.continueGuest')}
                  </Button>
                  <p className="mt-2 text-[11px] leading-relaxed text-ink-500">{t('auth.guestNote')}</p>
                </div>
              </div>
            </Card>

            <p className="mt-6 text-center text-xs leading-relaxed text-ink-500">
              {t('common.medicalDisclaimer')}{' '}
              <Link to="/privacy" className="font-semibold text-brand-700 hover:underline">{t('profile.privacy')}</Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
