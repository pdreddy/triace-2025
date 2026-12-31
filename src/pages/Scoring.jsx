import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ScoreEntry, canEnterScore } from '../components/ScoreEntry';
import TierLeagueLink from '../components/TierLeagueLink';
import { useGroups, groupLetter } from '../features/useGroups';
import { groupIds } from '@traice/core/leagueGroups.js';

// Enter score: captains enter their own team's matches, the admin any match.
export default function Scoring() {
  const { ready, user, admin, teams, mine, fixtures, submit } = useGroups();
  const [message, setMessage] = useState(''), [group, setGroup] = useState('group-a');
  const signedIn = admin || !!user?.captain;
  const scoreable = fixtures[group].filter(f => canEnterScore(f, admin && ['submitted', 'final'].includes(f.status), mine(f.home) || mine(f.away)));
  async function save(fixture, entry) {
    await submit(fixture, entry);
    setMessage(admin ? 'Result saved. Standings are updated.' : 'Score submitted. It counts once the admin approves it.');
    window.scrollTo(0, 0);
  }
  return (
    <section className="page narrow s26">
      <header className="page-head">
        <p className="eyebrow">{admin ? 'Signed in as admin' : signedIn ? 'Signed in as captain' : '2026 season'}</p>
        <h1>Enter score</h1>
        <p>{admin ? 'You can enter any match.' : signedIn ? 'You can enter your own team’s matches. Either captain can enter the score.' : 'Either captain can enter the score. Use your team password.'}</p>
      </header>
      <TierLeagueLink view="score" />
      {!ready && <div className="skeleton-list" aria-busy="true"><div className="skeleton-card" /></div>}
      {ready && !signedIn && (
        <div className="card"><p>Sign in with your team login to enter a score.</p><Link className="button" to="/login">Captain sign in</Link></div>
      )}
      {ready && signedIn && (
        <>
          {message && <div className="notice good" role="status"><p>{message} <Link to="/league">See the league</Link></p></div>}
          <div className="choice" role="group" aria-label="Group"><span>Group</span><div>
            {groupIds.map(id => <button key={id} type="button" aria-pressed={group === id} onClick={() => { setGroup(id); setMessage(''); }}>Group {groupLetter(id)}</button>)}
          </div></div>
          <ScoreEntry key={group} fixtures={scoreable} teams={teams} admin={admin} onSubmit={save} emptyMessage="There is no match for you to enter in this group now." />
        </>
      )}
    </section>
  );
}
