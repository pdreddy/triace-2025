import React, { useMemo, useState } from 'react';

const ruleCards = [
  { num: '01', icon: '🏃', category: 'Eligibility', priority: 'Must know', title: 'Player Participation (Round-Robin)', items: [
    ['👤', 'Regular Season', 'Each player must play a minimum of 3 days and a maximum of 6 days in the regular season.'],
    ['🎾', 'Singles Cap', 'Each player can play a maximum of 2 singles matches.'],
    ['🤝', 'Same Doubles Pair', 'The same doubles pair can partner together a maximum of 3 times — 3 match days or 6 matches.']
  ]},
  { num: '02', icon: '📝', category: 'Lineups', priority: 'Deadline', title: 'Lines', items: [
    ['🗓️', 'Match Day Deadline', '🎾 Lineups are due by 7:00 PM on your scheduled match day (Saturday or Sunday) — this is mandatory, even if you plan to play the match later in the week.'],
    ['😄', 'Missed Deadline', 'Miss it? Vinod, Uma, or I will set your lines. Yes, that includes their own teams.']
  ]},
  { num: '03', icon: '📅', category: 'Scheduling', priority: 'Process', title: 'Scheduling', items: [
    ['🤝', 'Mutual Agreement', "Postpone only by mutual agreement. The current week's match comes first."],
    ['✅', 'Before RR Ends', 'All postponed matches must be completed before the round-robin ends.'],
    ['🌦️', 'Buffer Week', 'There is an extra buffer week at the end of round-robin for weather make-ups.']
  ]},
  { num: '04', icon: '📊', category: 'Scoring', priority: 'Deadline', title: 'Scores', items: [
    ['🏆', 'Winning Captain', 'Winning captain posts the score by the immediate Monday EOD — strictly enforced.'],
    ['⏱️', 'Split Days', 'Splitting matches across days? Scores are still all due by that Monday.']
  ]},
  { num: '05', icon: '📋', category: 'Match Day', priority: 'Checklist', title: 'Match Day Protocol', items: [
    ['🎾', 'Arrive Early', 'Arrive 15 minutes early.'],
    ['🎾', 'Exchange Lineups', 'Exchange lineups before play.'],
    ['🎾', 'Lineups Lock', 'No lineup changes once started.'],
    ['🎾', 'Same-Day Finish', 'All lines must finish the same day.']
  ]},
  { num: '06', icon: '🏥', category: 'Eligibility', priority: 'Approval', title: 'Injuries', items: [
    ['📃', 'League (Round-Robin)', 'Replace with a similar UTR player or .5 lower level; requires Committee approval.'],
    ['🏅', 'Playoffs', 'Only if 2+ players are ruled out; requires Committee approval.']
  ]},
  { num: '07', icon: '⚡', category: 'Scoring', priority: 'Format', title: 'No-Ad Scoring', items: [
    ['🎾', 'Deciding Point', 'Deciding point at deuce.'],
    ['🎾', 'Receiver Choice', 'Receiver chooses side (no 2-point advantage).']
  ]},
  { num: '08', icon: '🤝', category: 'Conduct', priority: 'Always', title: 'Conduct & Fair Play', items: [
    ['🎾', 'Line Calls', 'Players make their own line calls.'],
    ['🎾', 'Disputes', 'Disputes → Committee decision.'],
    ['🎾', 'Respect', 'Respectful behavior is mandatory.'],
    ['⚠️', 'Misconduct', 'Misconduct = penalty.']
  ]},
  { num: '09', icon: '🌧️', category: 'Scheduling', priority: 'Weather', title: 'Weather & Postponements', items: [
    ['🌧️', 'Full Washout', 'A full washout gives teams a window to reschedule, play, and post.'],
    ['0️⃣', 'No Completion', "Can't make it happen? Zero points for that fixture."],
    ['🚫', 'No Mutual Agreement', 'Postpone or no-show for a non-weather reason without mutual agreement? The opponent can raise it.'],
    ['📉', 'Penalty', 'Penalty: 4 games (or a set) deducted — and the match still gets played on a later day.']
  ]}
];

const matchFlow = [
  ['1', 'Share Lineup', 'Captains post lines before play.'],
  ['2', 'Play 5 Lines', 'Singles, doubles and reverse doubles.'],
  ['3', 'Post Scores', 'Winning captain reports by immediate Monday EOD.'],
  ['4', 'Standings Update', 'Points, sets, games and head-to-head decide rank.']
];

const playoffSections = [
  ['Quarterfinals — Top half', [['QF1', 'A1 vs B4'], ['QF2', 'A2 vs B3']]],
  ['Quarterfinals — Bottom half', [['QF3', 'A3 vs B2'], ['QF4', 'A4 vs B1']]],
  ['Semifinals', [['SF1', 'QF1 vs QF3'], ['SF2', 'QF2 vs QF4']]],
  ['Finals', [['Final', 'SF1 vs SF2']]]
];

const ruleCategories = ['All', ...Array.from(new Set(ruleCards.map(card => card.category)))];

const quickHighlights = [
  ['🗓️', 'Lineups', '7:00 PM match day'],
  ['📊', 'Scores', 'Immediate Monday EOD'],
  ['🏆', 'Playoffs', 'Top 4 from each group'],
  ['🎾', 'Eligibility', '3–6 days · max 2 singles']
];

function RuleItem({ item }) {
  const [icon, label, value] = item;
  return (
    <div className="rl-item">
      <span className="rl-ic" aria-hidden="true">{icon}</span>
      <div><div className="rl-lbl">{label}</div><div className="rl-val">{value}</div></div>
    </div>
  );
}

function RuleCard({ card, defaultOpen = false }) {
  return (
    <details id={`rule-${card.num}`} className="card rl-card rl-rule-detail" data-testid={`rule-card-${card.num}`} open={defaultOpen}>
      <summary className="rl-card-head">
        <span className="rl-num">{card.num}</span>
        <span className="rl-chip" aria-hidden="true">{card.icon}</span>
        <span className="rl-title-wrap"><h3>{card.title}</h3><small>{card.category} · {card.priority}</small></span>
      </summary>
      <div className="rl-card-body">
        {card.items?.map(item => <RuleItem key={`${card.num}-${item[1]}`} item={item} />)}
      </div>
    </details>
  );
}

function RulesHero() {
  return (
    <section className="rl-hero-strip" aria-label="Rules quick highlights">
      {quickHighlights.map(([icon, label, value]) => (
        <div className="rl-hero-pill" key={label}>
          <span aria-hidden="true">{icon}</span>
          <div><small>{label}</small><strong>{value}</strong></div>
        </div>
      ))}
    </section>
  );
}

function PlayoffBracket() {
  return (
    <section className="card rl-playoffs" data-testid="playoff-bracket">
      <h2>🏆 Playoffs</h2>
      <p className="rl-bracket-intro"><strong>Top 4 from both groups qualify.</strong> Quarterfinal crossovers pit each group's high seeds against the other group's lowest.</p>
      <div className="rl-cross">
        {playoffSections.map(([title, rows]) => (
          <div key={title}>
            <div className="rl-bracket-sub">{title}</div>
            {rows.map(([label, match]) => <div className="rl-qf" key={label}><span>{label}</span><b>{match}</b></div>)}
          </div>
        ))}
      </div>
    </section>
  );
}

export default function Rules() {
  const [activeCategory, setActiveCategory] = useState('All');
  const [query, setQuery] = useState('');
  const normalizedQuery = query.trim().toLowerCase();
  const visibleRules = useMemo(() => ruleCards.filter(card => {
    const inCategory = activeCategory === 'All' || card.category === activeCategory;
    const haystack = `${card.title} ${card.category} ${card.priority} ${card.items.map(item => item.join(' ')).join(' ')}`.toLowerCase();
    return inCategory && (!normalizedQuery || haystack.includes(normalizedQuery));
  }), [activeCategory, normalizedQuery]);

  return (
    <main className="container rules-page-shell" data-testid="rules-page">
      <div className="page-title rl-dynamic-title">
        <div>
          <span className="rl-kicker">PWA-ready rulebook</span>
          <h1>Rules &amp; Format</h1>
          <p>Searchable, collapsible, and responsive for Chrome, iPhone, Android, tablets, and installed PWA mode.</p>
        </div>
        <div className="rl-title-stat"><strong>{ruleCards.length}</strong><small>Rule groups</small></div>
      </div>

      <RulesHero />

      <section className="card rl-control-panel" aria-label="Rule filters">
        <div className="rl-search-row">
          <input className="input" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search rules, deadlines, scoring…" data-testid="rules-search" />
          <span className="tag">{visibleRules.length} showing</span>
        </div>
        <div className="rl-filter-scroll" role="list" aria-label="Rule categories">
          {ruleCategories.map(category => (
            <button key={category} type="button" className={`rl-filter-chip ${activeCategory === category ? 'active' : ''}`} onClick={() => setActiveCategory(category)}>
              {category}
            </button>
          ))}
        </div>
      </section>

      <div className="rl-sec-head"><h2>Match Flow</h2><div className="ln" /></div>
      <section className="rl-flow rl-flow-four" data-testid="match-flow">
        {matchFlow.map(([num, title, text]) => (
          <div className="rl-step" key={num}><b>{num}</b><strong>{title}</strong><small>{text}</small></div>
        ))}
      </section>

      <div className="rl-sec-head"><h2>The Rules</h2><div className="ln" /></div>
      <section className="rl-grid" aria-live="polite">
        {visibleRules.map((card, index) => <RuleCard key={card.num} card={card} defaultOpen={index < 3} />)}
        {visibleRules.length === 0 && <div className="card rl-empty-state">No rules match your search. Clear filters to see the full rulebook.</div>}
      </section>

      <div className="rl-sec-head"><h2>Playoffs</h2><div className="ln" /></div>
      <PlayoffBracket />

      <div className="rl-sec-head"><h2>Remember</h2><div className="ln" /></div>
      <section className="rl-flow rl-reminders">
        <div className="rl-step"><b>🗓️</b><strong>Match Day 7 PM</strong><small>Lines are due for Saturday or Sunday fixtures.</small></div>
        <div className="rl-step"><b>📊</b><strong>Monday EOD</strong><small>Scores are due.</small></div>
      </section>

      <div className="rl-motto" data-testid="rules-motto">Let's go! 🎾</div>
    </main>
  );
}
