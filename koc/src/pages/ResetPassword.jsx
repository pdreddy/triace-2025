import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  verifyResetCode,
  confirmReset,
  passwordStrength,
  friendlyAuthError
} from '../services/UserAccountService';

// Set-New-Password page. Handles the Firebase password-reset action link
// (…/reset?mode=resetPassword&oobCode=…). Works in-app when the Firebase
// action URL points at this route; otherwise Firebase's hosted page is used.
export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const mode = params.get('mode');
  const oobCode = params.get('oobCode');

  const [phase, setPhase] = useState('verifying'); // 'verifying' | 'form' | 'done' | 'invalid'
  const [accountEmail, setAccountEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const strength = useMemo(() => passwordStrength(password), [password]);

  // Validate the action code as soon as the page opens.
  useEffect(() => {
    let cancelled = false;
    if (!oobCode || (mode && mode !== 'resetPassword')) { setPhase('invalid'); return; }
    verifyResetCode(oobCode)
      .then((email) => { if (!cancelled) { setAccountEmail(email || ''); setPhase('form'); } })
      .catch(() => { if (!cancelled) setPhase('invalid'); });
    return () => { cancelled = true; };
  }, [oobCode, mode]);

  // On success, bounce back to the login screen after a short beat.
  useEffect(() => {
    if (phase !== 'done') return undefined;
    const t = setTimeout(() => navigate('/login', { replace: true }), 3500);
    return () => clearTimeout(t);
  }, [phase, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return; // guard against double-submit
    setError('');
    if (!strength.isStrong) { setError('Use 8+ chars with upper, lower, number, and symbol.'); return; }
    if (password !== confirm) { setError('Passwords do not match.'); return; }
    setSaving(true);
    try {
      await confirmReset(oobCode, password);
      setPhase('done');
    } catch (err) {
      setError(friendlyAuthError(err?.code));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="lx-shell">
      <div className="lx-brand" aria-hidden="true">
        <div className="lx-brand-inner">
          <div className="lx-logos">
            <img src="/koc/logos/koc-logo.svg" alt="" className="lx-logo" />
            <span className="lx-x">×</span>
            <img src="/koc/logos/pprc-logo.svg" alt="" className="lx-logo" />
          </div>
          <h2 className="lx-brand-title">KOC Tennis League</h2>
          <p className="lx-brand-sub">Prosper Premier Racquet Club · Season 2024</p>
        </div>
        <div className="lx-brand-bg" />
      </div>

      <div className="lx-form-panel">
        <div className="lx-form-wrap" data-testid="reset-card">
          <div className="lx-form-header">
            <div className="lx-form-logo-pair" aria-label="KOC and PPRC">
              <img src="/koc/logos/koc-logo.svg" alt="KOC" />
              <span>×</span>
              <img src="/koc/logos/pprc-logo.svg" alt="PPRC" />
            </div>
            <div>
              <div className="lx-form-title">Set a new password</div>
              <div className="lx-form-sub">{accountEmail || 'KOC Tennis League portal'}</div>
            </div>
          </div>

          {error && <div className="lx-error" data-testid="reset-error"><span>⚠️</span> {error}</div>}

          {phase === 'verifying' && (
            <p className="lx-hint" data-testid="reset-verifying">Checking your reset link…</p>
          )}

          {phase === 'invalid' && (
            <div className="lx-form" data-testid="reset-invalid">
              <p className="lx-hint">This reset link is invalid or has expired. Request a new one from the sign-in screen.</p>
              <button type="button" className="lx-submit" onClick={() => navigate('/login', { replace: true })}>
                Back to sign in
              </button>
            </div>
          )}

          {phase === 'form' && (
            <form onSubmit={handleSubmit} className="lx-form">
              <div className="lx-field">
                <label className="lx-label">New password</label>
                <input
                  type="password"
                  className="lx-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="New password"
                  data-testid="reset-password-input"
                  autoComplete="new-password"
                  autoFocus
                />
                {password && (
                  <div className={`lx-strength s${strength.score}`} data-testid="reset-strength">
                    <i /><i /><i /><i />
                    <span>{strength.label}</span>
                  </div>
                )}
              </div>
              <div className="lx-field">
                <label className="lx-label">Confirm password</label>
                <input
                  type="password"
                  className="lx-input"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Re-enter new password"
                  data-testid="reset-confirm-input"
                  autoComplete="new-password"
                />
              </div>
              <button type="submit" className="lx-submit" data-testid="reset-submit-btn" disabled={saving}>
                {saving ? 'Updating…' : 'Update password'}
              </button>
            </form>
          )}

          {phase === 'done' && (
            <div className="lx-form" data-testid="reset-done">
              <p className="lx-hint">✅ Your password has been updated. Redirecting you to sign in…</p>
              <button type="button" className="lx-submit" onClick={() => navigate('/login', { replace: true })}>
                Go to sign in
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
