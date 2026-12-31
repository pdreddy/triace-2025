

function StatusPill({ mode, connected, online }) {
  const state = !online ? 'offline' : connected ? 'live' : 'connecting';
  const label = !online ? 'Offline' : connected ? (mode === 'Local demo' ? 'Demo · Live' : 'PostgreSQL · Live') : 'Connecting';   // the pill says where the data comes from
  return <span className={`status-pill ${state}`} title={mode}><i aria-hidden="true" />{label}</span>;
}

export { StatusPill };
