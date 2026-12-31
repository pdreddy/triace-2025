import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { useUserAccount } from '../contexts/UserAccountContext';
import useAppStore, { selectMatches, selectTeams } from '../store/appStore';
import { createPlayer, findPossibleDuplicates } from '../services/PlayerService';
import { getClaimedRosterNames, searchRosterPlayers } from '../services/ClaimService';

const HANDS = ['Right', 'Left', 'Ambidextrous'];
const STYLES = ['All-court', 'Aggressive baseliner', 'Serve & volley', 'Counterpuncher', 'Doubles specialist'];
const GENDERS = ['Male', 'Female', 'Non-binary', 'Prefer not to say'];

const EMPTY_PLAYER = {
  photoURL: '', fullName: '', displayName: '', nickname: '', gender: '', dob: '',
  city: '', state: '', country: '', dominantHand: '', playingStyle: '',
  singlesRating: '', doublesRating: '', utr: '', ntrp: '', homeClub: '', bio: ''
};

// Downscale a chosen image to a small JPEG data URL so avatars stay lightweight
// in RTDB (Firebase Storage integration can replace this in a later phase).
function downscaleImage(file, max = 224) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function initials(name) {
  return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
}

function WelcomeChoice({ onCreate, onClaim }) {
  return (
    <div className="ob-welcome">
      <span className="ob-kicker">One quick question</span>
      <h1 className="ob-title">Have you played KOC before?</h1>
      <p className="ob-sub">Did you play in KOC Season 3 or a newer season? We’ll either connect your existing player record or set up a new one with your UTR.</p>
      <div className="ob-choice-grid">
        <button type="button" className="ob-choice" onClick={onClaim} data-testid="onboarding-claim">
          <span className="ob-choice-icon claim" aria-hidden="true">🎾</span>
          <span className="ob-choice-copy">
            <span className="ob-choice-title">Yes — I’ve played (Season 3+)</span>
            <span className="ob-choice-desc">Find and claim your existing player — your match history, team, and ratings come with you.</span>
          </span>
          <span className="ob-choice-arrow" aria-hidden="true">›</span>
        </button>
        <button type="button" className="ob-choice" onClick={onCreate} data-testid="onboarding-create">
          <span className="ob-choice-icon create" aria-hidden="true">✨</span>
          <span className="ob-choice-copy">
            <span className="ob-choice-title">No — I’m new to KOC</span>
            <span className="ob-choice-desc">Create your player profile. We’ll collect your Singles &amp; Doubles UTR as your seed rating.</span>
          </span>
          <span className="ob-choice-arrow" aria-hidden="true">›</span>
        </button>
      </div>
    </div>
  );
}

function Field({ label, optional, children }) {
  return (
    <label className="ob-field">
      <span className="ob-field-label">{label}{optional && <em> (optional)</em>}</span>
      {children}
    </label>
  );
}

/* ── Claim: search your name from the KOC rosters and pull your record ──── */
function ClaimStep({ onBack, onSelect }) {
  const teams = useAppStore(selectTeams);
  const matches = useAppStore(selectMatches);
  const [q, setQ] = useState('');
  const [claimed, setClaimed] = useState(new Set());
  const results = useMemo(() => searchRosterPlayers(teams, matches, q), [teams, matches, q]);
  const enough = q.trim().length >= 3;

  // Which roster names are already claimed (so we can mark them unavailable).
  useEffect(() => { getClaimedRosterNames().then(setClaimed); }, []);

  return (
    <div className="ob-claim">
      <div className="ob-create-head">
        <button type="button" className="ob-back" onClick={onBack} aria-label="Back">‹</button>
        <div><span className="ob-kicker">Claim your player</span><h1 className="ob-title sm">Find your name</h1></div>
      </div>
      <p className="ob-claim-lead">Type at least 3 letters of your name (from KOC Season 3+), pick yourself from the list, then confirm and update your profile.</p>
      <input className="ob-input ob-claim-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type 3+ letters of your name…" data-testid="claim-search" autoFocus />
      <div className="ob-claim-results" data-testid="claim-results">
        {!enough && q.trim().length > 0 && <p className="ob-claim-empty">Keep typing — {3 - q.trim().length} more letter{3 - q.trim().length === 1 ? '' : 's'}.</p>}
        {enough && results.length === 0 && <p className="ob-claim-empty">No players match “{q}”. Check the spelling, or go back and create a new player.</p>}
        {enough && results.map((r) => {
          const taken = claimed.has(r.normalized);
          return (
            <div className={`ob-claim-card${taken ? ' taken' : ''}`} key={r.rosterKey}>
              <span className="ob-claim-avatar">{initials(r.name)}</span>
              <div className="ob-claim-info">
                <span className="ob-claim-name">{r.name}{r.isCaptain && <span className="ob-claim-cap">C</span>}</span>
                <span className="ob-claim-meta">{r.teamName || 'Free agent'}{r.rating ? ` · UTR ${r.rating}` : ''}</span>
                <span className="ob-claim-record">{r.matches} matches · {r.wins}W–{r.losses}L</span>
              </div>
              {taken
                ? <span className="ob-claim-taken-tag" title="Already claimed">Claimed</span>
                : <button type="button" className="btn small" onClick={() => onSelect(r)} data-testid={`claim-btn-${r.rosterKey}`}>This is me</button>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function Onboarding() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { account, masterUser, authReady, isSignedIn, emailVerified, logout: logoutAccount, resendVerification, refreshVerification } = useUserAccount();
  const [exiting, setExiting] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState('');
  // Deep-link from the auth screen's "claim" intent opens the claim step directly.
  const [step, setStep] = useState(params.get('step') === 'claim' ? 'claim' : 'welcome'); // 'welcome' | 'create' | 'claim'
  const [form, setForm] = useState(EMPTY_PLAYER);
  const [duplicates, setDuplicates] = useState([]);
  const [dupChecked, setDupChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [linkedRoster, setLinkedRoster] = useState(null);
  const fileRef = useRef(null);

  // Guard: must be signed in; if already has a player, leave onboarding.
  useEffect(() => {
    if (!authReady) return;
    if (!isSignedIn) { navigate('/signup', { replace: true }); return; }
    if (masterUser && masterUser.playerId) { navigate('/more', { replace: true }); }
  }, [authReady, isSignedIn, masterUser, navigate]);

  // Pull the selected roster player into the profile form and go straight to
  // "confirm & update" (create step, prefilled + linked to the roster identity).
  const handleResendVerify = async () => {
    setVerifyMsg('');
    try { await resendVerification(); setVerifyMsg('Verification email sent — check your inbox, then tap “I’ve verified”.'); }
    catch (e) { setVerifyMsg(e?.message || 'Could not send verification email.'); }
  };
  const handleRefreshVerify = async () => {
    setVerifyMsg('');
    const ok = await refreshVerification();
    setVerifyMsg(ok ? '✅ Email verified.' : 'Not verified yet. You can still claim your player and verify later.');
  };

  const handleSelectRoster = (r) => {
    setForm((f) => ({
      ...f,
      fullName: r.name,
      displayName: r.name.split(/\s+/)[0] || r.name,
      singlesRating: r.rating || '',
      doublesRating: r.rating || ''
    }));
    setLinkedRoster({ name: r.name, teamId: r.teamId, teamName: r.teamName, rosterKey: r.rosterKey, isCaptain: !!r.isCaptain });
    setDupChecked(true); // identity already chosen — skip the create-flow dup check
    setStep('create');
  };

  // Auto-select the KOC player matched on the sign-up name field, if passed via
  // ?pick=<rosterKey>&name=<name>, and jump straight to the prefilled profile.
  const claimTeams = useAppStore(selectTeams);
  const claimMatches = useAppStore(selectMatches);
  useEffect(() => {
    const pick = params.get('pick');
    const name = params.get('name');
    if (linkedRoster || (!pick && !name)) return;
    const results = searchRosterPlayers(claimTeams, claimMatches, name || pick || '');
    const match = results.find((r) => r.rosterKey === pick) || results[0];
    if (match) handleSelectRoster(match);
  }, [claimTeams, claimMatches, params, linkedRoster]); // eslint-disable-line react-hooks/exhaustive-deps

  // Seed name from the master record when the user opens Create.
  useEffect(() => {
    if (step === 'create' && masterUser && !form.fullName) {
      setForm((f) => ({ ...f, fullName: masterUser.fullName || '', displayName: masterUser.displayName || '' }));
    }
  }, [step, masterUser, form.fullName]);

  // Exit onboarding. Because the app forces player-less accounts back here from
  // every route, the only real way off this screen is to sign out — so exit
  // signs the account out and returns to the sign-in screen.
  const handleExit = useCallback(async () => {
    if (exiting) return;
    setExiting(true);
    try { await logoutAccount(); } catch {}
    navigate('/login', { replace: true });
  }, [exiting, logoutAccount, navigate]);

  const set = (key) => (e) => { setForm((f) => ({ ...f, [key]: e.target.value })); if (error) setError(''); };

  const onPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await downscaleImage(file);
      setForm((f) => ({ ...f, photoURL: dataUrl }));
    } catch { setError('Could not read that image. Try another.'); }
  };

  const runDuplicateCheck = useCallback(async () => {
    if (!form.fullName.trim()) return;
    const found = await findPossibleDuplicates({ fullName: form.fullName, city: form.city, homeClub: form.homeClub });
    setDuplicates(found);
    setDupChecked(true);
  }, [form.fullName, form.city, form.homeClub]);

  const canSubmit = useMemo(() => form.fullName.trim().length > 1 && String(form.singlesRating).trim() !== '' && !saving, [form.fullName, form.singlesRating, saving]);

  const handleCreate = async () => {
    setError('');
    if (!form.fullName.trim()) { setError('Full name is required.'); return; }
    if (String(form.singlesRating).trim() === '') { setError('Enter your Singles UTR — it’s your seed rating for tournaments.'); return; }
    if (!account?.uid) { setError('Your session expired. Please sign in again.'); return; }
    // Surface possible duplicates once before creating.
    if (!dupChecked) { await runDuplicateCheck(); return; }
    setSaving(true);
    try {
      const player = await createPlayer({ uid: account.uid, master: masterUser, form, linkedRoster });
      navigate('/more', { replace: true });
    } catch (err) {
      setError(err?.message || 'Could not save your player. Please try again.');
      setSaving(false);
    }
  };

  if (!authReady) {
    return (
      <main className="container onboarding-shell" data-testid="onboarding-page">
        <div className="ob-card">
          <button type="button" className="ob-exit" onClick={handleExit} disabled={exiting} data-testid="onboarding-exit" aria-label="Exit onboarding and sign out">
            {exiting ? 'Exiting…' : 'Exit ✕'}
          </button>
          <div className="ob-skeleton" /><div className="ob-skeleton short" />
          <p className="ob-sub" style={{ marginTop: '1rem' }}>Taking too long? <button type="button" className="lx-textlink" onClick={handleExit} style={{ display: 'inline' }}>Exit to sign in</button>.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="container onboarding-shell" data-testid="onboarding-page">
      <div className="ob-card">
        <button type="button" className="ob-exit" onClick={handleExit} disabled={exiting} data-testid="onboarding-exit" aria-label="Exit onboarding and sign out">
          {exiting ? 'Exiting…' : 'Exit ✕'}
        </button>

        {isSignedIn && !emailVerified && (
          <div className="ob-verify" role="status" data-testid="onboarding-verify-banner">
            <span aria-hidden="true">✉️</span>
            <div className="ob-verify-copy">
              <strong>Verify your email{account?.email ? ` (${account.email})` : ''}</strong>
              <span>Optional for now — you can still claim your existing player and verify later.</span>
            </div>
            <div className="ob-verify-actions">
              <button type="button" className="btn small ghost" onClick={handleResendVerify} data-testid="verify-resend">Resend</button>
              <button type="button" className="btn small" onClick={handleRefreshVerify} data-testid="verify-refresh">I’ve verified</button>
            </div>
          </div>
        )}
        {verifyMsg && <div className="ob-claim-banner" role="status" data-testid="onboarding-verify-msg"><span aria-hidden="true">ℹ️</span><span>{verifyMsg}</span></div>}

        {step === 'welcome' && <WelcomeChoice onCreate={() => setStep('create')} onClaim={() => setStep('claim')} />}

        {step === 'claim' && (
          <ClaimStep onSelect={handleSelectRoster} onBack={() => setStep('welcome')} />
        )}

        {step === 'create' && (
          <div className="ob-create">
            <div className="ob-create-head">
              <button type="button" className="ob-back" onClick={() => { setLinkedRoster(null); setStep(linkedRoster ? 'claim' : 'welcome'); }} aria-label="Back">‹</button>
              <div>
                <span className="ob-kicker">{linkedRoster ? 'Claim & update' : 'Create new player'}</span>
                <h1 className="ob-title sm">{linkedRoster ? 'Confirm your profile' : 'Your player profile'}</h1>
              </div>
            </div>

            {linkedRoster && (
              <div className="ob-claim-banner" data-testid="claim-banner">
                <span aria-hidden="true">🎾</span>
                <span>Claiming <strong>{linkedRoster.name}</strong>{linkedRoster.teamName ? ` · ${linkedRoster.teamName}` : ''} — update anything below, then save.</span>
              </div>
            )}

            <div className="ob-avatar-row">
              <div className="ob-avatar" style={form.photoURL ? { backgroundImage: `url(${form.photoURL})` } : undefined}>
                {!form.photoURL && <span>{initials(form.fullName)}</span>}
              </div>
              <div className="ob-avatar-actions">
                <button type="button" className="btn ghost small" onClick={() => fileRef.current?.click()}>Upload photo</button>
                {form.photoURL && <button type="button" className="btn ghost small" onClick={() => setForm((f) => ({ ...f, photoURL: '' }))}>Remove</button>}
                <input ref={fileRef} type="file" accept="image/*" onChange={onPhoto} hidden />
              </div>
            </div>

            {dupChecked && duplicates.length > 0 && (
              <div className="ob-dup" role="alert" data-testid="onboarding-duplicates">
                <strong>We found possible existing players.</strong>
                <ul>
                  {duplicates.map((d) => (
                    <li key={d.playerId}><span>{d.name}</span>{d.city && <em>{d.city}</em>}</li>
                  ))}
                </ul>
                <p className="ob-dup-note">Claiming an existing profile is available from the previous screen — or continue creating a new one.</p>
              </div>
            )}

            <div className="ob-utr" data-testid="create-utr">
              <div className="ob-utr-head">
                <span className="ob-utr-title">Your UTR — seed rating</span>
                <span className="ob-utr-note">Kept as your master rating and used to seed future tournaments.</span>
              </div>
              <div className="ob-utr-fields">
                <Field label="Singles UTR"><input className="ob-input" type="number" step="0.01" min="1" max="16.5" value={form.singlesRating} onChange={set('singlesRating')} placeholder="6.50" data-testid="create-singlesUtr" /></Field>
                <Field label="Doubles UTR"><input className="ob-input" type="number" step="0.01" min="1" max="16.5" value={form.doublesRating} onChange={set('doublesRating')} placeholder="6.50" data-testid="create-doublesUtr" /></Field>
              </div>
            </div>

            <div className="ob-grid">
              <Field label="Full name"><input className="ob-input" value={form.fullName} onChange={set('fullName')} onBlur={runDuplicateCheck} placeholder="Alex Rivera" data-testid="create-fullName" /></Field>
              <Field label="Display name"><input className="ob-input" value={form.displayName} onChange={set('displayName')} placeholder="Alex" /></Field>
              <Field label="Nickname" optional><input className="ob-input" value={form.nickname} onChange={set('nickname')} placeholder="Ace" /></Field>
              <Field label="Gender" optional>
                <select className="ob-input" value={form.gender} onChange={set('gender')}>
                  <option value="">Select…</option>
                  {GENDERS.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </Field>
              <Field label="Date of birth" optional><input className="ob-input" type="date" value={form.dob} onChange={set('dob')} /></Field>
              <Field label="City" optional><input className="ob-input" value={form.city} onChange={set('city')} onBlur={runDuplicateCheck} placeholder="Austin" /></Field>
              <Field label="State" optional><input className="ob-input" value={form.state} onChange={set('state')} placeholder="TX" /></Field>
              <Field label="Country" optional><input className="ob-input" value={form.country} onChange={set('country')} placeholder="USA" /></Field>
              <Field label="Dominant hand" optional>
                <select className="ob-input" value={form.dominantHand} onChange={set('dominantHand')}>
                  <option value="">Select…</option>
                  {HANDS.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </Field>
              <Field label="Preferred style" optional>
                <select className="ob-input" value={form.playingStyle} onChange={set('playingStyle')}>
                  <option value="">Select…</option>
                  {STYLES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </Field>
              <Field label="NTRP" optional><input className="ob-input" type="number" step="0.5" value={form.ntrp} onChange={set('ntrp')} placeholder="4.5" /></Field>
              <Field label="Home club" optional><input className="ob-input" value={form.homeClub} onChange={set('homeClub')} placeholder="Riverside Tennis Center" /></Field>
            </div>
            <Field label="Bio" optional><textarea className="ob-input ob-textarea" value={form.bio} onChange={set('bio')} rows={3} placeholder="Tell the league about your game…" /></Field>

            {error && <div className="auth-form-error" role="alert">{error}</div>}

            <div className="ob-actions">
              <button type="button" className="auth-submit" onClick={handleCreate} disabled={!canSubmit} data-testid="create-submit">
                {saving ? <span className="auth-spinner" aria-hidden="true" /> : (linkedRoster ? 'Claim & save my profile' : (dupChecked ? 'Create my player' : 'Continue'))}
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
