import React, { useEffect, useState } from 'react';

import { useAuth } from '../contexts/AuthContext';
import { ROLES, hasRole } from '../utils/roles';
import { addSponsor, removeSponsor, subscribeSponsors, TIERS } from '../services/SponsorService';

const TIER_ICON = { Platinum: '💠', Gold: '🥇', Silver: '🥈', Community: '🤝' };

export default function Sponsors() {
  const { session } = useAuth();
  const isAdmin = hasRole(session, [ROLES.ADMIN, ROLES.SUPER_ADMIN]);
  const [sponsors, setSponsors] = useState([]);
  const [form, setForm] = useState({ name: '', tier: 'Gold', url: '', blurb: '' });
  const [toast, setToast] = useState('');

  useEffect(() => subscribeSponsors(setSponsors), []);
  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 2800); };

  const add = async () => {
    try { await addSponsor(session, form); setForm({ name: '', tier: 'Gold', url: '', blurb: '' }); flash('Sponsor added.'); }
    catch (e) { flash(e.message); }
  };

  return (
    <main className="container social-shell" data-testid="sponsors-page">
      <header className="page-title social-hero">
        <div className="more-hero-copy">
          <span className="more-hero-kicker">Partners</span>
          <h1>Sponsors</h1>
          <p>The partners powering KOC.</p>
        </div>
      </header>

      {isAdmin && (
        <section className="card acx-section">
          <h2>Add sponsor</h2>
          <div className="acx-control-row">
            <input className="input" placeholder="Sponsor name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <select className="input" value={form.tier} onChange={(e) => setForm({ ...form, tier: e.target.value })}>{TIERS.map((t) => <option key={t}>{t}</option>)}</select>
          </div>
          <div className="acx-control-row">
            <input className="input" placeholder="Website URL (optional)" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
          </div>
          <div className="acx-control-row">
            <input className="input" placeholder="Short blurb (optional)" value={form.blurb} onChange={(e) => setForm({ ...form, blurb: e.target.value })} />
            <button className="btn small" onClick={add} data-testid="add-sponsor">Add</button>
          </div>
        </section>
      )}

      <section className="spon-grid" data-testid="sponsor-list">
        {sponsors.length === 0 && <div className="card"><p className="hint">No sponsors yet.</p></div>}
        {sponsors.map((s) => (
          <div className={`card spon-card tier-${s.tier?.toLowerCase()}`} key={s.id}>
            <div className="spon-top"><span className="spon-icon" aria-hidden="true">{TIER_ICON[s.tier] || '🤝'}</span><span className="spon-tier">{s.tier}</span></div>
            <h3 className="spon-name">{s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a> : s.name}</h3>
            {s.blurb && <p className="spon-blurb">{s.blurb}</p>}
            {isAdmin && <button className="btn small ghost spon-remove" onClick={() => removeSponsor(s.id, session)}>Remove</button>}
          </div>
        ))}
      </section>

      {toast && <div className="acx-toast" role="status">{toast}</div>}
    </main>
  );
}
