import { parseUtr } from '@traice/core/tournament.js';

const DAY = 86400000;
const waLink = (phone, text) =>
  `https://wa.me/${String(phone).replace(/^\+/, '')}?text=${encodeURIComponent(text)}`;
const ago = (ms) => {
  const days = Math.floor((Date.now() - ms) / DAY);
  return days < 1 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
};
const toUtr = (text) => (String(text).trim() ? parseUtr(text) : null);
const CONTACTS_KEY = 'traice.partnerContacts';
const loadContacts = () => {
  try {
    return JSON.parse(localStorage.getItem(CONTACTS_KEY)) || {};
  } catch {
    return {};
  }
};
const saveContact = (postId, value) => {
  try {
    localStorage.setItem(CONTACTS_KEY, JSON.stringify({ ...loadContacts(), [postId]: value }));
  } catch {
    /* storage blocked */
  }
};

export { ago, waLink, saveContact, loadContacts, toUtr, DAY };
