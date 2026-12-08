/**
 * Servicio de Notificaciones Locales y PWA para MakiPartner Mobile.
 * Permite alertar al contador cuando Desktop procesa un comprobante o hay vencimientos inminentes.
 */

export async function requestNotificationPermission(): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }

  if (Notification.permission === 'granted') {
    return true;
  }

  if (Notification.permission !== 'denied') {
    const permission = await Notification.requestPermission();
    return permission === 'granted';
  }

  return false;
}

export function showLocalNotification(title: string, options?: NotificationOptions): void {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return;
  }

  if (Notification.permission === 'granted') {
    try {
      new Notification(title, {
        icon: '/favicon.ico',
        badge: '/favicon.ico',
        ...options
      });

      // Vibración háptica en teléfonos móviles si está soportado
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate([100, 50, 100]);
      }
    } catch (e) {
      console.warn('[Notification Service] Error mostrando notificación:', e);
    }
  }
}

export function notificarComprobanteProcesadoDesktop(
  tipoComprobante: string,
  empresaNombre: string,
  total: number
): void {
  showLocalNotification('✅ Comprobante Procesado por Desktop', {
    body: `${tipoComprobante} de ${empresaNombre} ($${total.toFixed(2)}) fue ingresado como asiento contable en tu PC.`,
    tag: 'scan_processed'
  });
}

export function notificarVencimientoUrgente(
  tipoObligacion: string,
  empresaNombre: string,
  fechaLimite: string
): void {
  showLocalNotification('⚠️ Vencimiento SRI Próximo (<48h)', {
    body: `${tipoObligacion} de ${empresaNombre} vence el ${fechaLimite}. Revise las facturas pendientes.`,
    tag: `venc_${fechaLimite}`
  });
}

export function notificarConciliacionLista(empresaNombre: string): void {
  showLocalNotification('⚖️ Conciliación Bancaria Lista', {
    body: `El cruce entre Mayor y Banco para ${empresaNombre} fue procesado exitosamente por Desktop.`,
    tag: 'conciliacion_done'
  });
}
