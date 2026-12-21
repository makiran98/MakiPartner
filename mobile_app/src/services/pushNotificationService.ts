import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import { db, default as app } from '../firebase/config';

/**
 * Registra el dispositivo para recibir recordatorios fiscales cuando la PWA está cerrada.
 * Requiere HTTPS, permiso del usuario y VITE_FIREBASE_VAPID_KEY configurada.
 */
export async function registrarNotificacionesPush(despachoCode: string, uid: string): Promise<boolean> {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const vapidKey = env?.VITE_FIREBASE_VAPID_KEY;
  if (!despachoCode || !uid || !vapidKey) {
    console.info('[Push] Falta código de despacho, UID o clave VAPID; se mantienen alertas en primer plano.');
    return false;
  }
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !(await isSupported())) {
    return false;
  }
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;

  try {
    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: registration
    });
    if (!token) return false;

    await setDoc(doc(db, 'despachos', despachoCode, 'push_tokens', uid), {
      uid,
      token,
      platform: 'web-pwa',
      updatedAt: serverTimestamp()
    }, { merge: true });

    return true;
  } catch (error) {
    console.warn('[Push] No se pudo registrar el dispositivo:', error);
    return false;
  }
}
