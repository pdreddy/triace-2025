// One sign-in for everyone. Old accounts live under three different addresses (admins @traice.local, captains @captain.traice.local, players
// @player.traice.local), so the person types one name and we try each kind in turn. A typed e-mail address can only be a plain account.
const WRONG = 'Wrong username or password.';
const credentialsProblem = error => /wrong|no account|invalid|incorrect|not found|password/i.test(error?.message || '');

export async function signInAny(service, identifier, password) {
  const name = String(identifier ?? '').trim();
  const methods = name.includes('@') ? ['login'] : ['login', 'captainLogin', 'playerLogin'];
  let other = null;
  for (const method of methods) {
    try { await service[method](name, password); return method; }
    catch (error) { if (!credentialsProblem(error)) other ||= error; }
  }
  throw other || new Error(WRONG);   // a network or setup problem is shown as it is; a bad name or password is always the same sentence
}
