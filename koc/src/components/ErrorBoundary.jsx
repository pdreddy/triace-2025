import React from 'react';

// Contains render/runtime errors from a page so a single broken route shows a
// friendly recovery card instead of white-screening the whole app. The app shell
// (header/nav) stays mounted, and keying this boundary by route (see App) makes
// navigating away clear the error automatically.
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Surface for debugging; a real logger/Sentry hook can attach here later.
    console.error('Page crashed:', error, info?.componentStack);
  }

  handleReload = () => { try { window.location.reload(); } catch { /* ignore */ } };
  handleReset = () => this.setState({ error: null });

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="container" data-testid="error-boundary">
        <div className="card" style={{ maxWidth: 560, margin: '2rem auto', textAlign: 'center', padding: '2rem' }}>
          <div style={{ fontSize: '2.4rem', marginBottom: '.5rem' }} aria-hidden="true">🎾</div>
          <h1 style={{ marginTop: 0 }}>Something went wrong on this page</h1>
          <p className="hint" style={{ marginBottom: '1.25rem' }}>
            The rest of the app is fine — you can head back, or reload this page.
          </p>
          <div style={{ display: 'flex', gap: '.6rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <a className="btn" href="/koc/" onClick={this.handleReset} data-testid="error-home">Go home</a>
            <button type="button" className="btn ghost" onClick={this.handleReload} data-testid="error-reload">Reload page</button>
          </div>
        </div>
      </main>
    );
  }
}
