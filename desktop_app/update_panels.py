import json
import codecs

es = {
    "notif": {
        "titulo": "Notificaciones",
        "nuevas": "nuevas",
        "marcarLeidas": "Marcar todas como leídas",
        "leerTodas": "Leer todas",
        "limpiarTodo": "Limpiar todo",
        "sinNotif": "Sin notificaciones",
        "ahoraMismo": "ahora mismo",
        "haceMin": "hace {num} min",
        "haceH": "hace {num} h",
        "haceDias": "hace {num} días"
    },
    "p2pPanel": {
        "estadoDesconectado": "Desconectado",
        "estadoConectando": "Conectando...",
        "estadoEsperando": "Esperando par...",
        "estadoConectado": "Conectado",
        "estadoTransfiriendo": "Transfiriendo...",
        "estadoCompletado": "Transferencia OK",
        "estadoError": "Error de conexión",
        "archivoRecibido": "📥 Archivo recibido",
        "fueRecibido": "fue recibido por P2P",
        "enviandoArchivo": "📤 Enviando archivo...",
        "enTransito": "→ en tránsito P2P",
        "archivoEnviado": "✅ Archivo enviado",
        "llegCorrectamente": "llegó correctamente al destino",
        "tituloRed": "Red P2P Directa",
        "conectaDirectamente": "Conecta directamente con otra PC sin usar la nube. Elige tu rol:",
        "soyJefe": "👑 SOY EL JEFE",
        "recibeArchivos": "Recibe archivos",
        "soyEmpleado": "💼 SOY EMPLEADO",
        "enviaArchivos": "Envía archivos",
        "conectarServidor": "Conectar al servidor P2P",
        "requiereNode": "Requiere: node signaling-server.cjs activo",
        "esperandoEmpleado": "Esperando a un empleado...",
        "esperandoJefe": "Esperando al jefe...",
        "otraPcMismoModo": "La otra PC debe conectarse en el mismo modo P2P",
        "cancelar": "Cancelar",
        "canalActivo": "Canal P2P activo • Sin servidor en medio",
        "enviarJefe": "Enviar archivo al Jefe",
        "seleccionarArchivo": "Seleccionar archivo para enviar",
        "esperandoEnvio": "Esperando que el empleado envíe un archivo...",
        "transfCompletada": "¡Transferencia completada!",
        "cerrarConexion": "Cerrar conexión P2P",
        "errorConexion": "Error de conexión",
        "verificaServidor": "Verifica que el servidor de señalización esté activo:",
        "reintentar": "Reintentar"
    }
}

en = {
    "notif": {
        "titulo": "Notifications",
        "nuevas": "new",
        "marcarLeidas": "Mark all as read",
        "leerTodas": "Read all",
        "limpiarTodo": "Clear all",
        "sinNotif": "No notifications",
        "ahoraMismo": "just now",
        "haceMin": "{num} min ago",
        "haceH": "{num} h ago",
        "haceDias": "{num} days ago"
    },
    "p2pPanel": {
        "estadoDesconectado": "Disconnected",
        "estadoConectando": "Connecting...",
        "estadoEsperando": "Waiting for peer...",
        "estadoConectado": "Connected",
        "estadoTransfiriendo": "Transferring...",
        "estadoCompletado": "Transfer OK",
        "estadoError": "Connection Error",
        "archivoRecibido": "📥 File received",
        "fueRecibido": "was received via P2P",
        "enviandoArchivo": "📤 Sending file...",
        "enTransito": "→ in transit P2P",
        "archivoEnviado": "✅ File sent",
        "llegCorrectamente": "arrived successfully at destination",
        "tituloRed": "Direct P2P Network",
        "conectaDirectamente": "Connect directly with another PC without using the cloud. Choose your role:",
        "soyJefe": "👑 I AM THE BOSS",
        "recibeArchivos": "Receive files",
        "soyEmpleado": "💼 I AM AN EMPLOYEE",
        "enviaArchivos": "Send files",
        "conectarServidor": "Connect to P2P server",
        "requiereNode": "Requires: node signaling-server.cjs running",
        "esperandoEmpleado": "Waiting for an employee...",
        "esperandoJefe": "Waiting for the boss...",
        "otraPcMismoModo": "The other PC must connect in the same P2P mode",
        "cancelar": "Cancel",
        "canalActivo": "Active P2P Channel • No server in the middle",
        "enviarJefe": "Send file to Boss",
        "seleccionarArchivo": "Select file to send",
        "esperandoEnvio": "Waiting for the employee to send a file...",
        "transfCompletada": "Transfer completed!",
        "cerrarConexion": "Close P2P connection",
        "errorConexion": "Connection Error",
        "verificaServidor": "Verify that the signaling server is running:",
        "reintentar": "Retry"
    }
}

with codecs.open("src/i18n/translations.ts", "r", "utf-8") as f:
    content = f.read()

es_str = json.dumps(es, ensure_ascii=False, indent=4)[1:-1].strip() + ","
en_str = json.dumps(en, ensure_ascii=False, indent=4)[1:-1].strip() + ","

es_str = es_str.replace('"notif":', 'notif:').replace('"p2pPanel":', 'p2pPanel:')
en_str = en_str.replace('"notif":', 'notif:').replace('"p2pPanel":', 'p2pPanel:')

# insert ES
idx_es = content.find("    auth: {")
content = content[:idx_es] + es_str + "\n" + content[idx_es:]

# insert EN
idx_en = content.find("    auth: {", idx_es + len(es_str) + 10)
content = content[:idx_en] + en_str + "\n" + content[idx_en:]

with codecs.open("src/i18n/translations.ts", "w", "utf-8") as f:
    f.write(content)

# Update NotifPanel.tsx
with codecs.open("src/NotifPanel.tsx", "r", "utf-8") as f:
    notif = f.read()

notif = notif.replace("import { useNotif } from './context/NotifContext'", "import { useNotif } from './context/NotifContext'\nimport { useT } from './context/i18nContext'")

# Since timeAgo is outside the component, let's redefine it inside
notif = notif.replace("""function timeAgo(date: Date): string {
  const secs = Math.floor((Date.now() - date.getTime()) / 1000)
  if (secs < 60) return 'ahora mismo'
  if (secs < 3600) return `hace ${Math.floor(secs / 60)} min`
  if (secs < 86400) return `hace ${Math.floor(secs / 3600)} h`
  return `hace ${Math.floor(secs / 86400)} días`
}""", "")

notif = notif.replace("export default function NotifPanel({ open, onClose }: NotifPanelProps) {", """export default function NotifPanel({ open, onClose }: NotifPanelProps) {
  const t = useT()
  const i = t.notif
  function timeAgo(date: Date): string {
    const secs = Math.floor((Date.now() - date.getTime()) / 1000)
    if (secs < 60) return i.ahoraMismo
    if (secs < 3600) return i.haceMin.replace('{num}', Math.floor(secs / 60).toString())
    if (secs < 86400) return i.haceH.replace('{num}', Math.floor(secs / 3600).toString())
    return i.haceDias.replace('{num}', Math.floor(secs / 86400).toString())
  }""")

notif = notif.replace("Notificaciones", "{i.titulo}")
notif = notif.replace(" nuevas\n", " {i.nuevas}\n")
notif = notif.replace('"Marcar todas como leídas"', "{i.marcarLeidas}")
notif = notif.replace("Leer todas", "{i.leerTodas}")
notif = notif.replace('"Limpiar todo"', "{i.limpiarTodo}")
notif = notif.replace("Sin notificaciones", "{i.sinNotif}")

with codecs.open("src/NotifPanel.tsx", "w", "utf-8") as f:
    f.write(notif)


# Update P2PPanel.tsx
with codecs.open("src/P2PPanel.tsx", "r", "utf-8") as f:
    p2p = f.read()

p2p = p2p.replace("import { useNotif } from './context/NotifContext'", "import { useNotif } from './context/NotifContext'\nimport { useT } from './context/i18nContext'")

p2p = p2p.replace("""const STATUS_CONFIG = {
  desconectado:    { color: '#6b7280', label: 'Desconectado',    icon: WifiOff },
  conectando:      { color: '#f59e0b', label: 'Conectando...',   icon: Loader2 },
  'esperando-peer':{ color: '#8a2be2', label: 'Esperando par...', icon: Radio },
  conectado:       { color: '#22c55e', label: 'Conectado',       icon: Wifi },
  transfiriendo:   { color: '#00e5ff', label: 'Transfiriendo...', icon: Loader2 },
  completado:      { color: '#22c55e', label: 'Transferencia OK', icon: CheckCircle2 },
  error:           { color: '#ff003c', label: 'Error de conexión', icon: AlertCircle },
}""", """const getStatusConfig = (i: any) => ({
  desconectado:    { color: '#6b7280', label: i.estadoDesconectado,    icon: WifiOff },
  conectando:      { color: '#f59e0b', label: i.estadoConectando,   icon: Loader2 },
  'esperando-peer':{ color: '#8a2be2', label: i.estadoEsperando, icon: Radio },
  conectado:       { color: '#22c55e', label: i.estadoConectado,       icon: Wifi },
  transfiriendo:   { color: '#00e5ff', label: i.estadoTransfiriendo, icon: Loader2 },
  completado:      { color: '#22c55e', label: i.estadoCompletado, icon: CheckCircle2 },
  error:           { color: '#ff003c', label: i.estadoError, icon: AlertCircle },
})""")

p2p = p2p.replace("const STATUS_CONFIG", "const STATUS_CONFIG_TYPE") # to avoid typescript errors later but let's just do:

p2p = p2p.replace("export default function P2PPanel() {", """export default function P2PPanel() {
  const t = useT()
  const i = t.p2pPanel
  const STATUS_CONFIG = getStatusConfig(i)
""")

p2p = p2p.replace("'📥 Archivo recibido'", "i.archivoRecibido")
p2p = p2p.replace("`${info.fileName} (${formatSize(info.fileSize)}) fue recibido por P2P`", "`${info.fileName} (${formatSize(info.fileSize)}) ${i.fueRecibido}`")

p2p = p2p.replace("'📤 Enviando archivo...'", "i.enviandoArchivo")
p2p = p2p.replace("`${file.name} (${formatSize(file.size)}) → en tránsito P2P`", "`${file.name} (${formatSize(file.size)}) ${i.enTransito}`")

p2p = p2p.replace("'✅ Archivo enviado'", "i.archivoEnviado")
p2p = p2p.replace("`${file.name} llegó correctamente al destino`", "`${file.name} ${i.llegCorrectamente}`")

replacements_p2p = {
    "Red P2P Directa": "{i.tituloRed}",
    "Conecta directamente con otra PC sin usar la nube. Elige tu rol:": "{i.conectaDirectamente}",
    "👑 SOY EL JEFE": "{i.soyJefe}",
    "Recibe archivos": "{i.recibeArchivos}",
    "💼 SOY EMPLEADO": "{i.soyEmpleado}",
    "Envía archivos": "{i.enviaArchivos}",
    "Conectar al servidor P2P": "{i.conectarServidor}",
    "Requiere: <code style={{ color: '#6b7280' }}>node signaling-server.cjs</code> activo": "{i.requiereNode.split('node')[0]}<code style={{ color: '#6b7280' }}>node signaling-server.cjs</code>{i.requiereNode.split('.cjs')[1]}",
    "'Esperando a un empleado...' : 'Esperando al jefe...'": "i.esperandoEmpleado : i.esperandoJefe",
    "La otra PC debe conectarse en el mismo modo P2P": "{i.otraPcMismoModo}",
    ">Cancelar<": ">{i.cancelar}<",
    "Canal P2P activo • Sin servidor en medio": "{i.canalActivo}",
    "Enviar archivo al Jefe": "{i.enviarJefe}",
    "Seleccionar archivo para enviar": "{i.seleccionarArchivo}",
    "Esperando que el empleado envíe un archivo...": "{i.esperandoEnvio}",
    "¡Transferencia completada!": "{i.transfCompletada}",
    "Cerrar conexión P2P": "{i.cerrarConexion}",
    ">Error de conexión<": ">{i.errorConexion}<",
    "Verifica que el servidor de señalización esté activo:": "{i.verificaServidor}",
    ">Reintentar<": ">{i.reintentar}<"
}

for old, new in replacements_p2p.items():
    p2p = p2p.replace(old, new)
    
# Fix type error `keyof typeof STATUS_CONFIG` which was referencing the old object
p2p = p2p.replace("keyof typeof STATUS_CONFIG", "keyof ReturnType<typeof getStatusConfig>")

with codecs.open("src/P2PPanel.tsx", "w", "utf-8") as f:
    f.write(p2p)

print("Translations, NotifPanel, and P2PPanel updated successfully.")
