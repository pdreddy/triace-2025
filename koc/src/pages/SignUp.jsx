import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { useUserAccount } from '../contexts/UserAccountContext';
import useAppStore, { selectMatches, selectTeams } from '../store/appStore';
import { searchRosterPlayers } from '../services/ClaimService';
import {
  checkPhoneExists,
  friendlyAuthError,
  passwordStrength,
  validateSignup
} from '../services/UserAccountService';

const EMPTY = { fullName: '', email: '', phone: '', password: '', confirmPassword: '' };

export default function SignUp() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { signUp, login, isSignedIn, needsOnboarding, account, masterUser, logout } = useUserAccount();
  const teams = useAppStore(selectTeams);
  const matches = useAppStore(selectMatches);
  const switchAccount = params.get('switch') === '1';
  const [mode, setMode] = useState(params.get('mode') === 'signin' ? 'signin' : 'signup'); // 'signup' | 'signin'
  const [claimIntent, setClaimIntent] = useState(params.get('intent') === 'claim');
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [phoneWarning, setPhoneWarning] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [picked, setPicked] = useState(null);      // matched KOC roster player
  const [showSuggest, setShowSuggest] = useState(false);

  // Suggest existing KOC players as the name is typed (returning-player detection).
  const suggestions = useMemo(
    () => (showSuggest && !picked ? searchRosterPlayers(teams, matches, form.fullName, 6) : []),
    [showSuggest, picked, teams, matches, form.fullName]
  );

  // Once the account + master record resolve, move the user forward — straight
  // to the claim step (pre-selecting the matched player) when relevant.
  useEffect(() => {
    if (!isSignedIn || switchAccount) return;
    if (needsOnboarding) {
      if (picked) navigate(`/onboarding?step=claim&pick=${encodeURIComponent(picked.rosterKey)}&name=${encodeURIComponent(picked.name)}`, { replace: true });
      else navigate(claimIntent ? '/onboarding?step=claim' : '/onboarding', { replace: true });
    } else navigate('/', { replace: true });
  }, [isSignedIn, needsOnboarding, claimIntent, picked, navigate, switchAccount]);

  const strength = useMemo(() => passwordStrength(form.password), [form.password]);


  if (isSignedIn && switchAccount) {
    const signedInName = masterUser?.fullName || account?.displayName || account?.email || 'this account';
    return (
      <main className="container auth-shell" data-testid="signup-switch-account">
        <div className="auth-card">
          <div className="auth-brand"><span className="auth-logo" aria-hidden="true">🎾</span><span className="auth-brand-name">KOC</span></div>
          <h1 className="auth-title">You’re signed in as {signedInName}</h1>
          <p className="auth-sub">To register or claim a different player profile, sign out first. This prevents new claims from attaching to the wrong account.</p>
          <button type="button" className="auth-submit" onClick={async () => { await logout(); navigate('/signup?intent=claim', { replace: true }); }} data-testid="signup-switch-logout">Use a different account</button>
          <button type="button" className="auth-alt-link" onClick={() => navigate('/more')} data-testid="signup-switch-continue">Continue as {signedInName}</button>
        </div>
      </main>
    );
  }


  const set = (key) => (e) => {
    const value = e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    if (formError) setFormError('');
    if (key === 'fullName') { setPicked(null); setShowSuggest(true); }
  };

  const pickRoster = (r) => {
    setForm((f) => ({ ...f, fullName: r.name }));
    setPicked(r);
    setClaimIntent(true);
    setShowSuggest(false);
  };

  const blur = (key) => async () => {
    setTouched((t) => ({ ...t, [key]: true }));
    if (mode === 'signup') {
      const { errors: errs } = validateSignup(form);
      setErrors(errs);
      if (key === 'phone' && !errs.phone && form.phone) {
        const exists = await checkPhoneExists(form.phone);
        setPhoneWarning(exists ? 'This phone number is already linked to another account.' : '');
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    if (mode === 'signup') {
      const { valid, errors: errs } = validateSignup(form);
      setErrors(errs);
      setTouched({ fullName: true, email: true, phone: true, password: true, confirmPassword: true });
      if (!valid) return;
    } else if (!form.email || !form.password) {
      setFormError('Enter your email and password.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        try {
          await signUp({ fullName: form.fullName, email: form.email, phone: form.phone, password: form.password });
        } catch (err) {
          if (err?.code !== 'auth/email-already-in-use') throw err;
          // Returning players often start on Sign Up by mistake. If the password
          // they entered is their existing one, sign them in and continue to the
          // claim flow instead of blocking with an "email already registered" error.
          try {
            await login({ email: form.email, password: form.password });
          } catch {
            setMode('signin');
            setFormError('That email is already registered. We switched you to Sign In — enter your existing password to claim your player.');
            setSubmitting(false);
          }
        }
      } else {
        await login({ email: form.email, password: form.password });
      }
      // Navigation happens in the effect once auth state + master record resolve.
    } catch (err) {
      setFormError(friendlyAuthError(err?.code));
      setSubmitting(false);
    }
  };

  const isSignup = mode === 'signup';
  const fieldError = (key) => (touched[key] ? errors[key] : '');

  return (
    <main className="container auth-shell" data-testid="signup-page">
      <div className="auth-card" role="form" aria-label={isSignup ? 'Create account' : 'Sign in'}>
        <div className="auth-brand">
          <span className="auth-logo" aria-hidden="true">🎾</span>
          <span className="auth-brand-name">KOC</span>
        </div>

        <div className="auth-switch" role="tablist" aria-label="Account mode">
          <button type="button" role="tab" aria-selected={isSignup} className={`auth-switch-btn${isSignup ? ' active' : ''}`} onClick={() => { setMode('signup'); setFormError(''); }}>Sign Up</button>
          <button type="button" role="tab" aria-selected={!isSignup} className={`auth-switch-btn${!isSignup ? ' active' : ''}`} onClick={() => { setMode('signin'); setFormError(''); }}>Sign In</button>
          <span className={`auth-switch-thumb ${isSignup ? 'left' : 'right'}`} aria-hidden="true" />
        </div>

        <h1 className="auth-title">{isSignup ? 'Create your account' : 'Welcome back'}</h1>
        <p className="auth-sub">{isSignup ? 'Join the KOC community — coins, rankings, and your player profile await.' : 'Sign in to continue to your profile.'}</p>

        <button
          type="button"
          className={`auth-claim-toggle${claimIntent ? ' on' : ''}`}
          onClick={() => setClaimIntent((v) => !v)}
          aria-pressed={claimIntent}
          data-testid="signup-claim-toggle"
        >
          <span className="auth-claim-icon" aria-hidden="true">🎾</span>
          <span className="auth-claim-copy">
            <span className="auth-claim-title">I’ve played KOC before — claim my player</span>
            <span className="auth-claim-desc">{claimIntent ? 'You’ll search for and claim your existing player right after this step.' : 'Tap if you played Season 3 or later. Turn this on to claim your existing profile.'}</span>
          </span>
          <span className="auth-claim-check" aria-hidden="true">{claimIntent ? '✓' : '＋'}</span>
        </button>

        <form onSubmit={handleSubmit} noValidate>
          {isSignup && (
            <label className="auth-field auth-name-field">
              <span className="auth-label">Full name</span>
              <input className={`auth-input${fieldError('fullName') ? ' invalid' : ''}`} value={form.fullName} onChange={set('fullName')} onBlur={blur('fullName')} autoComplete="off" placeholder="Start typing your name…" data-testid="signup-fullName" />
              {suggestions.length > 0 && (
                <div className="auth-suggest" data-testid="signup-name-suggest">
                  <span className="auth-suggest-head">Found in KOC — is this you?</span>
                  {suggestions.map((r) => (
                    <button type="button" key={r.rosterKey} className="auth-suggest-item" onMouseDown={(e) => { e.preventDefault(); pickRoster(r); }} data-testid={`signup-suggest-${r.rosterKey}`}>
                      <span className="auth-suggest-name">{r.name}</span>
                      <span className="auth-suggest-meta">{r.teamName || 'Free agent'}{r.rating ? ` · UTR ${r.rating}` : ''}</span>
                    </button>
                  ))}
                </div>
              )}
              {picked && <span className="auth-found" data-testid="signup-found">✓ We found your KOC record — we’ll pull your profile after sign-up.</span>}
              {fieldError('fullName') && <span className="auth-err">{errors.fullName}</span>}
            </label>
          )}

          <label className="auth-field">
            <span className="auth-label">Email</span>
            <input className={`auth-input${fieldError('email') ? ' invalid' : ''}`} type="email" value={form.email} onChange={set('email')} onBlur={blur('email')} autoComplete="email" placeholder="you@example.com" data-testid="signup-email" />
            {fieldError('email') && <span className="auth-err">{errors.email}</span>}
          </label>

          {isSignup && (
            <label className="auth-field">
              <span className="auth-label">Phone number</span>
              <input className={`auth-input${fieldError('phone') ? ' invalid' : ''}`} type="tel" value={form.phone} onChange={set('phone')} onBlur={blur('phone')} autoComplete="tel" placeholder="+1 555 123 4567" data-testid="signup-phone" />
              {fieldError('phone') && <span className="auth-err">{errors.phone}</span>}
              {!fieldError('phone') && phoneWarning && <span className="auth-warn">⚠️ {phoneWarning}</span>}
            </label>
          )}

          <label className="auth-field">
            <span className="auth-label">Password</span>
            <div className="auth-input-wrap">
              <input className={`auth-input${fieldError('password') ? ' invalid' : ''}`} type={showPw ? 'text' : 'password'} value={form.password} onChange={set('password')} onBlur={blur('password')} autoComplete={isSignup ? 'new-password' : 'current-password'} placeholder="••••••••" data-testid="signup-password" />
              <button type="button" className="auth-eye" onClick={() => setShowPw((s) => !s)} aria-label={showPw ? 'Hide password' : 'Show password'}>{showPw ? '🙈' : '👁️'}</button>
            </div>
            {isSignup && form.password && (
              <div className="auth-strength" aria-hidden="true">
                <div className="auth-strength-track">
                  <div className={`auth-strength-fill s${strength.score}`} />
                </div>
                <span className="auth-strength-label">{strength.label}</span>
              </div>
            )}
            {fieldError('password') && <span className="auth-err">{errors.password}</span>}
          </label>

          {isSignup && (
            <label className="auth-field">
              <span className="auth-label">Confirm password</span>
              <input className={`auth-input${fieldError('confirmPassword') ? ' invalid' : ''}`} type={showPw ? 'text' : 'password'} value={form.confirmPassword} onChange={set('confirmPassword')} onBlur={blur('confirmPassword')} autoComplete="new-password" placeholder="••••••••" data-testid="signup-confirm" />
              {fieldError('confirmPassword') && <span className="auth-err">{errors.confirmPassword}</span>}
            </label>
          )}

          {formError && <div className="auth-form-error" role="alert">{formError}</div>}

          <button type="submit" className="auth-submit" disabled={submitting} data-testid="signup-submit">
            {submitting ? <span className="auth-spinner" aria-hidden="true" /> : (isSignup ? (claimIntent ? 'Create account & claim' : 'Create account') : (claimIntent ? 'Sign in & claim' : 'Sign in'))}
          </button>
        </form>

        <p className="auth-foot">
          {isSignup ? 'Already have an account? ' : "Don't have an account? "}
          <button type="button" className="auth-link" onClick={() => { setMode(isSignup ? 'signin' : 'signup'); setFormError(''); }}>
            {isSignup ? 'Sign in' : 'Sign up'}
          </button>
        </p>
        <div className="auth-alt">
          <button type="button" className="auth-alt-link" onClick={() => navigate('/login')} data-testid="signup-captain-login">Captain / Admin login</button>
        </div>
        <p className="auth-legal">Your password is secured by Firebase Authentication and never stored in our database.</p>
      </div>
    </main>
  );
}
