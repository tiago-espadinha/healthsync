import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { sendNotification } from '../src/services/notificationService.ts';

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
