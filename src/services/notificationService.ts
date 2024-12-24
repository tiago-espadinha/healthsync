export type NotificationPermissionState = 'granted' | 'denied' | 'default';

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (!('Notification' in window)) {
    return 'denied';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  const result = await Notification.requestPermission();
  return result as NotificationPermissionState;
}

export function getNotificationPermission(): NotificationPermissionState {
  if (!('Notification' in window)) return 'denied';
  return Notification.permission as NotificationPermissionState;
}

export function sendNotification(title: string, options?: NotificationOptions): void {
  if (!('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  new Notification(title, {
    icon: '/vite.svg',
    badge: '/vite.svg',
    ...options,
  });
}

export function isNotificationSupported(): boolean {
  return 'Notification' in window;
}
