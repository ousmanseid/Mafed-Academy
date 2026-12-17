/**
 * Tells the header bell to re-read the unread count after this tab marks notifications as read.
 * New notifications from other users arrive through the live stream ('notifications' domain) instead.
 */
export const NOTIFICATIONS_CHANGED_EVENT = 'mafed:notifications-changed';

export function notifyNotificationsChanged() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
}
