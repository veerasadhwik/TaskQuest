export type NotificationSupportStatus = 'supported' | 'unsupported';

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    return null;
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export interface SerializedPushSubscription {
  endpoint: string;
  p256dh: string;
  authKey: string;
}

export async function requestPermissionAndSubscribe(): Promise<{
  permission: NotificationPermission | 'unsupported';
  subscription: SerializedPushSubscription | null;
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { permission: 'unsupported', subscription: null };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { permission, subscription: null };
  }

  const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY?.trim();
  if (!vapidPublicKey || !isPushSupported()) {
    return { permission, subscription: null };
  }

  const registration = await registerServiceWorker();
  if (!registration) {
    return { permission, subscription: null };
  }

  const existing = await registration.pushManager.getSubscription();
  const pushSub =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
    }));

  const json = pushSub.toJSON();
  const endpoint = json.endpoint ?? '';
  const p256dh = json.keys?.p256dh ?? '';
  const authKey = json.keys?.auth ?? '';

  if (!endpoint || !p256dh || !authKey) {
    return { permission, subscription: null };
  }

  return {
    permission,
    subscription: { endpoint, p256dh, authKey },
  };
}

export function showLocalNotification(title: string, body: string, tag: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    new Notification(title, {
      body,
      icon: '/icons/icon.svg',
      tag,
    });
  } catch {
    // Some mobile browsers only allow notifications via ServiceWorkerRegistration.showNotification
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.ready.then((reg) =>
        reg.showNotification(title, { body, icon: '/icons/icon.svg', tag })
      );
    }
  }
}
