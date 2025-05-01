import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import {
  getNotificationPermission, isNotificationSupported, requestNotificationPermission, sendNotification,
} from '../src/services/notificationService.ts';

/** A browser with this answer to the permission, or without notifications at all. */
function browser(permission?: NotificationPermission, asked: NotificationPermission = 'denied') {
  const shown: string[] = [];
  class FakeNotification {
    static permission = permission;
    static requestPermission = async () => asked;
    constructor(title: string) {
      shown.push(title);
    }
  }
  const window = permission ? { Notification: FakeNotification } : {};
  Object.assign(globalThis, { window, Notification: permission && FakeNotification });
  return shown;
}

test('the permission is asked for unless already granted, and the answer is passed on', async () => {
  browser('default', 'granted');
  assert.equal(isNotificationSupported(), true);
  assert.equal(getNotificationPermission(), 'default');
  assert.equal(await requestNotificationPermission(), 'granted');

  browser('granted', 'denied');
  assert.equal(await requestNotificationPermission(), 'granted');
});

for (const permission of ['default', 'denied'] as const) {
  test(`nothing is shown while the permission is ${permission}`, () => {
    const shown = browser(permission);
    sendNotification('Reminder');
    assert.deepEqual(shown, []);
  });
}

test('a browser without notifications counts as denied and shows nothing', async () => {
  browser();
  assert.equal(isNotificationSupported(), false);
  assert.equal(getNotificationPermission(), 'denied');
  assert.equal(await requestNotificationPermission(), 'denied');
  sendNotification('Reminder');
});

test('notifications name an icon and badge that ship with the app', () => {
  const sent: NotificationOptions[] = [];
  class FakeNotification {
    static permission = 'granted';
    constructor(_title: string, options: NotificationOptions) {
      sent.push(options);
    }
  }
  Object.assign(globalThis, { window: { Notification: FakeNotification }, Notification: FakeNotification });

  sendNotification('Reminder', { body: 'Time to take it' });

  assert.equal(sent.length, 1);
  assert.equal(sent[0].body, 'Time to take it');
  for (const path of [sent[0].icon, sent[0].badge]) {
    assert.ok(path?.startsWith('/'), `${path} is not a root path`);
    assert.ok(existsSync(new URL(`../public${path}`, import.meta.url)), `${path} is not in public/`);
  }
});
