// A rule the player or organizer broke (not a fault in the system). Its `name` is what callers check, so the backend and
// the demo server can turn it into a clear message without importing this class.
export class ValidationError extends Error { constructor(message) { super(message); this.name = 'ValidationError'; } }
