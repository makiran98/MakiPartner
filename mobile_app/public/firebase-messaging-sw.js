/* Firebase Cloud Messaging service worker for MakiPartner Mobile. */
importScripts("https://www.gstatic.com/firebasejs/12.19.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/12.19.0/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyD7rr4OQ_QK0UDG2HQryqm0Lk_0ASfs05I",
  authDomain: "makipartner.firebaseapp.com",
  projectId: "makipartner",
  storageBucket: "makipartner.firebasestorage.app",
  messagingSenderId: "542918868673",
  appId: "1:542918868673:web:a62e3d3fa54e58b8128362"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage(payload => {
  const data = payload.data || {};
  const title = data.title || "MakiPartner";
  const options = {
    body: data.body || "Tienes una actualización tributaria.",
    icon: "/favicon.ico",
    badge: "/favicon.ico",
    tag: data.eventId || "maki-fiscal",
    data: { url: data.url || "/?tab=calendario" }
  };
  return self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/?tab=calendario", self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if ("focus" in client) {
        await client.navigate(target);
        return client.focus();
      }
    }
    return clients.openWindow(target);
  })());
});
