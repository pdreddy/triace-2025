import { poll as subscribe } from './poll.js';
import { publicStateToApp } from '../models/tournament.js';

export function createClubService(demo = false) {
  const authListeners = new Set();
  let authRequest;
  async function request(path, data) {
    const response = await fetch(`/api/${path}`, {
      credentials: 'same-origin',
      headers: data ? { 'Content-Type': 'application/json' } : {},
      method: data ? 'POST' : 'GET',
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'The club request failed.');
    return body;
  }
  const connections = new Set();
  const poll = (path, apply, error) => subscribe(() => request(path), apply, error, demo ? 600 : 5000);
  async function refreshAuth() {
    // Concurrent subscriptions must not create competing anonymous session cookies.
    authRequest ||= request('session').finally(() => {
      authRequest = null;
    });
    const user = await authRequest;
    authListeners.forEach((fn) => fn(user));
  }
  return {
    mode: demo ? 'Local demo' : 'PostgreSQL',
    info: {
      projectId: demo ? 'Local PostgreSQL' : 'PostgreSQL',
      root: 'traice2_0',
      season1Path: 'traice2_0/season1',
      demo,
    },
    subscribePublic(callback, error) {
      return poll(
        'public',
        (data) => {
          connections.forEach((fn) => fn(true));
          callback({ ...publicStateToApp(data), ladderPractice: data.ladderPractice });
        },
        (err) => {
          connections.forEach((fn) => fn(false));
          error(err);
        },
      );
    },
    async runChecks(report) {
      try {
        await request('health');
        report({ id: 'db', label: 'PostgreSQL', status: 'ok', detail: 'Tournament database is available.' });
      } catch (error) {
        report({ id: 'db', label: 'PostgreSQL', status: 'fail', detail: error.message });
      }
    },
    subscribeConnection(callback) {
      connections.add(callback);
      return () => connections.delete(callback);
    },
    subscribeAuth(callback, error) {
      authListeners.add(callback);
      refreshAuth().catch(error);
      const timer = setInterval(() => refreshAuth().catch(error), 60000);
      return () => {
        clearInterval(timer);
        authListeners.delete(callback);
      };
    },
    subscribeLadder: (path, callback, error = () => {}) =>
      poll(`ladder?path=${encodeURIComponent(path)}`, callback, error),
    ladderAction: (payload) => request('ladder-action', payload),
    ladderDemo: demo
      ? {
          seed: () => request('ladder-demo-seed', {}),
          async loginAs(playerId) {
            await request('ladder-demo-login', { playerId });
            await refreshAuth();
          },
        }
      : undefined,
    subscribeKoc: (callback, error) => poll('koc', callback, error),
    manageKoc: (payload) => request('koc', payload),
    subscribePrivate: (callback, error) => poll('registrations', callback, error),
    getMyRegistration: (teamId) => request(`my-registration?teamId=${encodeURIComponent(teamId)}`),
    subscribeMyTeams: (uid, callback) => poll('my-teams', callback, () => callback({})),
    async login(username, password) {
      await request('login', { username, password });
      await refreshAuth();
    },
    async logout() {
      await request('logout', {});
      await refreshAuth();
    },
    register: (payload) => request('register', payload),
    saveConfiguration: (payload) => request('configuration', payload),
    recalculate: () => request('recalculate', {}),
    getGroupRosterDrafts: () => request('group-roster-drafts'),
    generateFixtures: (payload) => request('generate-fixtures', payload),
    generatePlayoffs: (payload) => request('generate-playoffs', payload),
    createPartnerPost: (payload) => request('partner-post', payload),
    expressInterest: (payload) => request('partner-interest', payload),
    closePartnerPost: (payload) => request('partner-close', payload),
    markPartnerPicked: (payload) => request('partner-picked', payload),
    reopenPartnerPost: (payload) => request('partner-reopen', payload),
    subscribeMyPartnerPosts: (uid, callback) => poll('partner-mine', callback, () => callback({})),
    backupNow: () => request('backup-now', {}),
    saveCalendar: (payload) => request('calendar', payload),
    autoSchedule: (payload) => request('auto-schedule', payload),
    addBufferWeeks: (payload) => request('add-buffer', payload),
    listAdmins: () => request('admins', {}),
    createAdmin: (payload) => request('admin-create', payload),
    resetAdminPassword: (payload) => request('admin-reset', payload),
    removeAdmin: (payload) => request('admin-remove', payload),
    saveEarlyBird: (payload) => request('early-bird', payload),
    saveLeagueRules: (payload) => request('league-rules', payload),
    setSchedule: (payload) => request('set-schedule', payload),
    moveFixture: (payload) => request('move-fixture', payload),
    issueChallenge: (payload) => request('issue-challenge', payload),
    updateTeam: (payload) => request('update-team', payload),
    linkPprc: (payload) => request('link-pprc', payload),
    syncPprcUtr: (payload) => request('sync-pprc-utr', payload),
    withdrawTeam: (payload) => request('withdraw-team', payload),
    resetCaptainLogin: (payload) => request('reset-captain-login', payload),
    async playerLogin(username, password) {
      await request('player-login', { username, password });
      await refreshAuth();
    },
    async captainLogin(username, password) {
      await request('captain-login', { username, password });
      await refreshAuth();
    },
    importSeason1: (season) => request('import-season1', { season }),
    manageSeason: (payload) => request('season', payload),
    submitResult: (payload) => request('submit-result', payload),
    reviewResult: (payload) => request('review-result', payload),
  };
}
