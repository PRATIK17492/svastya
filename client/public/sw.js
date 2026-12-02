/* Svasthya service worker.
 *
 * This worker deliberately does not cache application files. It exists so Web
 * Push reminders can be displayed when the Svasthya tab is closed and so a
 * notification click can focus or open the relevant page.
 *
 * In-page reminders work without this worker or without server Web Push keys.
 */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function safePayload(event) {
  if (!event.data) return {};
  try {
    const parsed = event.data.json();
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    try {
      return { body: event.data.text() };
    } catch {
      return {};
    }
  }
}

self.addEventListener('push', (event) => {
  const payload = safePayload(event);
  const title = typeof payload.title === 'string' && payload.title.trim()
    ? payload.title.trim().slice(0, 120)
    : 'Svasthya reminder';
  const body = typeof payload.body === 'string' && payload.body.trim()
    ? payload.body.trim().slice(0, 400)
    : 'Open Svasthya to review your daily routine.';
  const target = typeof payload.url === 'string' && payload.url.startsWith('/')
    ? payload.url
    : '/reminders';
  const tag = typeof payload.tag === 'string' && payload.tag
    ? payload.tag.slice(0, 180)
    : 'svasthya-reminder';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      renotify: true,
      icon: '/logo.svg',
      badge: '/logo.svg',
      lang: 'en',
      data: { url: target, receivedAt: new Date().toISOString() },
      actions: [{ action: 'open', title: 'Open Svasthya' }],
    }).catch((error) => {
      // Some browsers reject unsupported options; retry with the essentials.
      console.warn('Svasthya notification could not be shown with all options.', error);
      return self.registration.showNotification(title, {
        body,
        tag,
        icon: '/logo.svg',
        data: { url: target },
      });
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const raw = event.notification.data && event.notification.data.url;
  const target = typeof raw === 'string' && raw.startsWith('/') ? raw : '/reminders';
  const targetUrl = new URL(target, self.location.origin).href;

  event.waitUntil((async () => {
    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windowClients) {
      try {
        const clientUrl = new URL(client.url);
        if (clientUrl.origin !== self.location.origin) continue;
        if ('navigate' in client) {
          await client.navigate(targetUrl);
        }
        await client.focus();
        return;
      } catch {
        // Try the next client.
      }
    }
    if (self.clients.openWindow) {
      await self.clients.openWindow(targetUrl);
    }
  })());
});
