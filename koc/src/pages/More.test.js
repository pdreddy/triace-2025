jest.mock('../services/AuditService', () => ({ writeAuditLog: jest.fn() }));
// UserAccountContext pulls in firebase (import.meta), which the Jest/babel pipeline
// can't parse; buildMoreSections doesn't use it, so stub it out for this unit test.
jest.mock('../contexts/UserAccountContext', () => ({ useUserAccount: () => ({ isSignedIn: false }) }));
// NotificationService also imports firebase (import.meta); stub it for this unit test.
jest.mock('../services/NotificationService', () => ({ subscribeNotifications: () => () => {}, unreadCount: () => 0 }));
import { buildMoreSections } from './More';
import { ROLES } from '../utils/roles';

const labels = (sections) => sections.flatMap(section => section.items.map(item => item.label));

test('captain More shortcuts include lineup, notifications, and public overflow links', () => {
  const sectionLabels = buildMoreSections({ role: ROLES.CAPTAIN, teamName: 'Baseline Bashers' }).map(section => section.title);
  const itemLabels = labels(buildMoreSections({ role: ROLES.CAPTAIN, teamName: 'Baseline Bashers' }));
  expect(sectionLabels).toContain('Captain shortcuts');
  expect(itemLabels).toEqual(expect.arrayContaining(['My Lineup', 'Enter Score', 'Notifications', 'Matchups', 'Rules', 'Match History']));
});

test('super admin More shortcuts include admin, audit, team management, and public overflow links', () => {
  const itemLabels = labels(buildMoreSections({ role: ROLES.SUPER_ADMIN }));
  expect(itemLabels).toEqual(expect.arrayContaining(['Admin Dashboard', 'Audit Logs', 'Team Management', 'Enter Score', 'Schedule']));
});
