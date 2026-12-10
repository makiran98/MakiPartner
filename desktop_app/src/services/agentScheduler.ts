/**
 * agentScheduler.ts - Agente Proactivo de Notificaciones Diarias
 * Al iniciar la app, revisa automaticamente el estado contable y fiscal
 * de todas las empresas y emite notificaciones sin que el contador las pida.
 */
import { db } from '../db/database'
import { getDiaVencimientoSRI } from './fiscalAdvisor'
import { isPilotoAutomatico } from './autonomousBuzon'
import { generarAsientoContableNomina } from './nominaAsientoGenerator'

export interface NotifAgente {
  type: 'alerta' | 'recordatorio' | 'sistema' | 'exito'
  title: string
  message: string
  icon: string
  empresaId?: string
  empresaNombre?: string
}

/**
 * Lanza una notificación nativa del Sistema Operativo (Web Notifications API).
 * Solicita permiso la primera vez. Las notificaciones funcionan aunque la app
 * esté minimizada o en segundo plano.
 */
async function dispararNotificacionOS(
  title: string,
  body: string,
  urgencia: 'alta' | 'normal' = 'normal'
): Promise<void> {
  try {
    if (!('Notification' in window)) return

    // Solicitar permiso si aún no se ha otorgado
    if (Notification.permission === 'default') {
      await Notification.requestPermission()
    }

    if (Notification.permission !== 'granted') return

    const notif = new Notification(`🛡️ Tecont — ${title}`, {
      body,
      icon: '/favicon.ico',
      badge: '/favicon.ico',
      tag: `maki-${urgencia}-${Date.now()}`,
      requireInteraction: urgencia === 'alta', // Alta urgencia: el usuario debe cerrarla manualmente
      silent: urgencia === 'normal'
    })

    // Auto-cerrar las normales a los 8 segundos
    if (urgencia === 'normal') {
      setTimeout(() => notif.close(), 8000)
    }
  } catch (e) {
    // Silenciar errores de notificación (entornos sin soporte, modo privado, etc.)
    console.warn('[agentScheduler] OS Notification no disponible:', e)
  }
}

const LLAVE_ULTIMA_REVISION = 'maki_scheduler_ultima_revision'

function yaReviso(): boolean {
  const ultima = localStorage.getItem(LLAVE_ULTIMA_REVISION)
  if (!ultima) return false
  const hoy = new Date().toDateString()
  return ultima === hoy
}

function marcarRevision() {
  localStorage.setItem(LLAVE_ULTIMA_REVISION, new Date().toDateString())
}

export async function ejecutarRevisionDiaria(
  addNotif: (n: NotifAgente) => void,
  forzar = false
): Promise<void> {
  if (!forzar && yaReviso()) return

  try {
    const empresas = await db.empresas.toArray()
    if (empresas.length === 0) return

    const hoy = new Date()
    const anio = hoy.getFullYear()
    const mes = hoy.getMonth() + 1
    const mesPad = String(mes).padStart(2, '0')
    const prefijo = `${anio}-${mesPad}`

    let totalBorrador = 0
    let totalSinProcesar = 0
    let empresasEnRiesgo: string[] = []

    for (const empresa of empresas) {
      const eid = String(empresa.id)

      // 1. Asientos en borrador sin aprobar
      const borradores = await db.asientosContables
        .where('empresaId').equals(eid)
        .toArray()
        .then(all => all.filter(a => a.estado === 'borrador' && a.fecha?.startsWith(prefijo)))

      if (borradores.length > 0) {
        totalBorrador += borradores.length
      }

      // 2. Alertas tributarias: sólo vencimientos vinculados a una regla SRI
      // importada y confirmada. Los eventos heredados/inferidos no disparan avisos.
      const fiscalEvents = await db.eventosFiscales.toArray()
      const todayIso = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).toISOString().slice(0, 10)
      for (const event of fiscalEvents) {
        const verified = (event as any).sriFuenteVerificada === true
        const eventEmpresaId = String((event as any).empresaId ?? '')
        if (!verified || eventEmpresaId !== eid || (event as any).estado === 'declarado') continue
        if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(event.fecha || '')) continue

        const [yearEvent, monthEvent, dayEvent] = event.fecha.split('-').map(Number)
        const eventDate = new Date(yearEvent, monthEvent - 1, dayEvent)
        const diffDias = Math.round((eventDate.getTime() - new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime()) / 86400000)
        const threshold = diffDias < 0 ? 'overdue' : diffDias === 0 ? 'today' : diffDias <= 3 ? '3d' : diffDias <= 7 ? '7d' : ''
        if (!threshold || diffDias < -15) continue

        const alertKey = `maki_sri_alert_${event.id}_${threshold}_${event.fecha}`
        if (localStorage.getItem(alertKey)) continue
        localStorage.setItem(alertKey, new Date().toISOString())

        const title = diffDias < 0
          ? `Declaración vencida — ${empresa.nombre}`
          : diffDias === 0
            ? `Vence hoy — ${empresa.nombre}`
            : `Vence en ${diffDias} días — ${empresa.nombre}`
        const message = `${event.titulo}. RUC ${empresa.ruc}. Fecha límite: ${event.fecha}. ${event.descripcion || ''}`
        addNotif({
          type: 'alerta',
          title,
          message,
          icon: diffDias < 0 ? '🚨' : '🔔',
          empresaId: eid,
          empresaNombre: empresa.nombre,
        })
        await dispararNotificacionOS(title, message, diffDias <= 3 ? 'alta' : 'normal')
      }

      // 3. Verificar si hay asientos del mes actual
      const asientosMes = await db.asientosContables
        .where('empresaId').equals(eid)
        .toArray()
        .then(all => all.filter(a => a.fecha?.startsWith(prefijo)))

      if (asientosMes.length === 0 && hoy.getDate() > 5) {
        totalSinProcesar++
      }
    }

    // Notificacion consolidada de borradores
    if (totalBorrador > 0) {
      addNotif({
        type: 'recordatorio',
        title: `📋 ${totalBorrador} asientos pendientes de aprobacion`,
        message: `Hay ${totalBorrador} asientos en borrador que el Agente genero automaticamente. Aprueba desde el panel Agente > Asientos.`,
        icon: '📑',
      })
    }

    // Notificacion de empresas sin movimientos
    if (totalSinProcesar > 0) {
      addNotif({
        type: 'recordatorio',
        title: `📥 ${totalSinProcesar} empresas sin comprobantes este mes`,
        message: `Arrastra los XML o PDF al Buzon Fiscal Autonomo para que el Agente los procese automaticamente.`,
        icon: '📂',
      })
    }

    // 4. Verificación y liquidación de nómina a fin de mes (a partir del día 25)
    if (hoy.getDate() >= 25) {
      const totalEmpleados = await db.empleadosCliente.count()
      if (totalEmpleados > 0) {
        const docRefNomina = `ROL-${anio}-${mesPad}`
        const asientosNomina = await db.asientosContables
          .filter(a => Boolean(a.documentoRef && a.documentoRef.startsWith(docRefNomina)))
          .count()

        if (asientosNomina === 0) {
          if (isPilotoAutomatico() && hoy.getDate() >= 28) {
            // Piloto Automático: Liquidar y asentar nómina en firme automáticamente
            for (const empresa of empresas) {
              try {
                const empId = empresa.id ?? '1'
                const res = await generarAsientoContableNomina(empId, mes, anio, true)
                if (res.ok) {
                  addNotif({
                    type: 'exito',
                    title: `⚡ Rol de Pagos auto-asentado — ${empresa.nombre}`,
                    message: `Piloto Automático: Nómina y provisiones IESS de ${mesPad}/${anio} contabilizadas automáticamente con partida doble cuadrada.`,
                    icon: '🤖',
                    empresaId: String(empresa.id),
                    empresaNombre: empresa.nombre
                  })
                  // 🔔 OS Notification — confirmar asiento automático
                  await dispararNotificacionOS(
                    `Nómina asentada automáticamente — ${empresa.nombre}`,
                    `El Piloto Automático contabilizó el Rol de Pagos ${mesPad}/${anio} con partida doble cuadrada. Revisa en Tecont > Asientos.`,
                    'normal'
                  )
                }
              } catch (errNomina) {
                console.warn('[agentScheduler] Error auto-asentando nómina en piloto automático:', errNomina)
              }
            }
          } else {
            addNotif({
              type: 'recordatorio',
              title: `💼 Nómina de ${mesPad}/${anio} pendiente de asentar`,
              message: `Estamos en período de cierre de mes. Asienta las provisiones IESS y décimos desde Recursos Humanos > Contabilizar Rol con 1 clic.`,
              icon: '👥'
            })
          }
        }
      }
    }

    // Saludo del agente si todo esta bien
    if (totalBorrador === 0 && empresasEnRiesgo.length === 0 && totalSinProcesar === 0) {
      addNotif({
        type: 'sistema',
        title: '✅ Agente: Todo en orden',
        message: `Revision diaria completada. ${empresas.length} empresas al dia. Sin alertas pendientes.`,
        icon: '🤖',
      })
    }

    marcarRevision()
  } catch (err) {
    console.warn('[AgentScheduler] Error en revision diaria:', err)
  }
}

/**
 * Inicializa el scheduler al arrancar la app.
 * Espera 3 segundos para no bloquear el arranque.
 */
export function iniciarScheduler(addNotif: (n: NotifAgente) => void): void {
  setTimeout(async () => {
    // 1. Auto-sembrar el calendario fiscal para el año en curso (todos los vencimientos)
    try {
      const { sembrarCalendarioTodasEmpresas } = await import('./calendarioAutoSeeder')
      await sembrarCalendarioTodasEmpresas(new Date().getFullYear())
    } catch (e) {
      console.warn('[agentScheduler] Error sembrando calendario:', e)
    }
    // 2. Ejecutar revisión diaria de alertas
    ejecutarRevisionDiaria(addNotif).catch(console.warn)
  }, 3000)
}
