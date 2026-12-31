// Serialize reads so a slow response cannot overwrite newer data. Deliver once
// after recovery even when the value is unchanged, to clear the error state.
export function poll(load, apply, onError, intervalMs) {
  let stopped = false;
  let loading = false;
  let last;
  async function run() {
    if (stopped || loading) return;
    loading = true;
    try {
      const value = await load();
      if (stopped) return;
      const text = JSON.stringify(value ?? null);
      if (text !== last) apply(value);
      last = text;
    } catch (error) {
      last = undefined;
      if (!stopped) onError(error);
    } finally {
      loading = false;
    }
  }
  const refresh = () => {
    if (!globalThis.document || document.visibilityState === 'visible') run();
  };
  run();
  const timer = setInterval(refresh, intervalMs);
  globalThis.document?.addEventListener('visibilitychange', refresh);
  return () => {
    stopped = true;
    clearInterval(timer);
    globalThis.document?.removeEventListener('visibilitychange', refresh);
  };
}
