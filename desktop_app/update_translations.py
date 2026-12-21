import json
import codecs

es = {
    "configuracion": {
        "titulo": "Configuración Enterprise",
        "subtitulo": "Ajustes avanzados para tu firma contable",
        "tabs": {
            "general": "General",
            "seguridad": "Privacidad y Seguridad",
            "notificaciones": "Notificaciones",
            "p2p": "Red y Archivos",
            "marca": "Marca Empresarial",
            "acerca": "Acerca de MakiPartner"
        },
        "general": {
            "interfazSistema": "Interfaz y Sistema",
            "temaVisual": "Tema Visual",
            "temaOscuro": "Modo Oscuro (Recomendado)",
            "temaClaro": "Modo Claro",
            "temaHC": "Alto Contraste",
            "inicioSistema": "Inicio del Sistema",
            "ejecutarWindows": "Ejecutar al iniciar Windows",
            "idiomaIdentidad": "Idioma e Identidad",
            "idiomaApp": "Idioma de la Aplicación",
            "es": "Español (Latinoamérica)",
            "en": "Inglés (US)",
            "clavePro": "Clave de Activación (PRO)",
            "comprar": "Comprar",
            "formatoFechaExport": "Formato de Fecha y Exportaciones"
        },
        "seguridad": {
            "controlVisibilidad": "Control de Visibilidad",
            "modoDiscreto": "Modo Discreto por defecto",
            "modoDiscretoDesc": "Oculta saldos, ingresos y montos en la pantalla principal. Haz hover para verlos. Ideal si hay clientes cerca.",
            "accesoSistema": "Acceso al Sistema",
            "dosfa": "Autenticación en Dos Pasos (2FA)",
            "dosfaDesc": "Exige un código de Google Authenticator al abrir la app.",
            "cerrarSesion": "Cerrar sesión por inactividad",
            "min5": "5 minutos",
            "min15": "15 minutos",
            "min30": "30 minutos",
            "hora1": "1 hora",
            "nunca": "Nunca (Bajo tu propio riesgo)",
            "auditoria": "Auditoría Interna",
            "registroActividad": "Registro de Actividad",
            "registroActividadDesc": "Descarga un log detallado de quién inició sesión, subió archivos o modificó registros en los últimos 30 días.",
            "exportarLog": "Exportar Log (.CSV)"
        },
        "notificaciones": {
            "comportamiento": "Comportamiento del Sistema",
            "sonido": "Reproducir sonido",
            "sonidoDesc": "Suena en notificaciones críticas o de chat P2P.",
            "pushWin": "Push Notifications en Windows",
            "pushWinDesc": "Muestra la notificación en el área de sistema de Windows aunque la app esté minimizada.",
            "alertasContables": "Alertas Contables Especializadas",
            "avisoImpuestos": "Avisar Vencimiento de Impuestos (SRI/SUNAT/DIAN)",
            "dias3": "3 días antes",
            "dias5": "5 días antes",
            "dias7": "7 días antes",
            "diaMismo": "El mismo día (No recomendado)",
            "alertaDescuadre": "Alerta de descuadre en Conciliación",
            "alertaDescuadreDesc": "Pintar de rojo y enviar notificación urgente si el saldo contable difiere del bancario."
        },
        "p2p": {
            "sincronizacion": "Sincronización Local (P2P)",
            "autoAceptar": "Aceptar archivos de red automáticamente",
            "autoAceptarDesc": "Descargar directamente al recibir desde un equipo de la misma red local.",
            "limiteTransferencia": "Límite de tamaño por transferencia P2P",
            "limite50": "50 MB por archivo",
            "limite100": "100 MB por archivo",
            "limiteUnl": "Ilimitado (Puede saturar la red interna)",
            "almacenamientoOptimizacion": "Almacenamiento & Optimización",
            "comprimirPdf": "Comprimir comprobantes automáticamente",
            "comprimirPdfDesc": "Reduce el peso de facturas (PDF) e imágenes para optimizar espacio en el servidor/disco.",
            "dirRespaldo": "Directorio de Respaldo Local",
            "explorar": "Explorar...",
            "dirRespaldoDesc": "Ruta predeterminada para guardar copias de seguridad de la base de datos (OPFS) y exportaciones del despacho."
        },
        "acerca": {
            "versionCore": "Versión del Core",
            "licenciadoA": "Licenciado a",
            "idDispositivo": "ID de Dispositivo Seguro",
            "motorBd": "Motor de Base de Datos",
            "nativoCifrado": "OPFS Nativo (Cifrado)",
            "derechos": "© 2026 MakiPartner Software. Todos los derechos reservados.",
            "disenado": "Diseñado exclusivamente para firmas contables y consultores tributarios de alto rendimiento."
        },
        "marca": {
            "personalizacion": "Personalización de Marca",
            "personalizacionDesc": "Personaliza la identidad visual de la plataforma para que refleje la marca de tu firma. Los cambios se aplican inmediatamente en toda la interfaz.",
            "planEmpresarial": "Plan Empresarial:",
            "planEmpresarialDesc": "Tus empleados verán el nombre y logo de tu firma en lugar de \"MakiPartner\". El sistema base sigue siendo el mismo.",
            "logoFirma": "Logo de la Firma",
            "logoCargado": "✓ Logo cargado — Click para cambiar",
            "subirLogo": "Subir logo (PNG, SVG, JPG)",
            "recomendadoTransparente": "Recomendado: fondo transparente",
            "eliminarLogo": "✕ Eliminar logo",
            "vistaPrevia": "Vista Previa del Sidebar",
            "plataforma": "Plataforma",
            "nombreFirma": "Nombre de la Firma",
            "ejPerez": "Ej: Pérez & Asociados",
            "reemplazaMaki": "Reemplaza \"MakiPartner\" en el sidebar y la pantalla de inicio",
            "eslogan": "Eslogan / Tagline",
            "ejFirma": "Ej: FIRMA CONTABLE CERTIFICADA",
            "reemplazaContabilidad": "Reemplaza \"CONTABILIDAD PROFESIONAL\" bajo el logo",
            "colorPrincipal": "Color Principal de la Marca",
            "guardadaCorectamente": "¡Marca guardada correctamente!",
            "aplicarPersonalizacion": "Aplicar Personalización de Marca",
            "nota": "Nota:",
            "notaDesc": "Los cambios de nombre y logo se guardan localmente en esta instalación. Para que aparezcan en las computadoras de tus empleados, deberás generar un nuevo instalador con estos valores preconfigurados (Plan White Label completo)."
        }
    }
}

en = {
    "configuracion": {
        "titulo": "Enterprise Settings",
        "subtitulo": "Advanced settings for your accounting firm",
        "tabs": {
            "general": "General",
            "seguridad": "Privacy & Security",
            "notificaciones": "Notifications",
            "p2p": "Network & Files",
            "marca": "Brand Customization",
            "acerca": "About MakiPartner"
        },
        "general": {
            "interfazSistema": "Interface & System",
            "temaVisual": "Visual Theme",
            "temaOscuro": "Dark Mode (Recommended)",
            "temaClaro": "Light Mode",
            "temaHC": "High Contrast",
            "inicioSistema": "System Startup",
            "ejecutarWindows": "Run at Windows startup",
            "idiomaIdentidad": "Language & Identity",
            "idiomaApp": "Application Language",
            "es": "Spanish (Latin America)",
            "en": "English (US)",
            "clavePro": "Activation Key (PRO)",
            "comprar": "Buy",
            "formatoFechaExport": "Date Format & Exports"
        },
        "seguridad": {
            "controlVisibilidad": "Visibility Control",
            "modoDiscreto": "Discreet Mode by default",
            "modoDiscretoDesc": "Hides balances, income, and amounts on the main screen. Hover to see them. Ideal if clients are nearby.",
            "accesoSistema": "System Access",
            "dosfa": "Two-Factor Authentication (2FA)",
            "dosfaDesc": "Requires a Google Authenticator code when opening the app.",
            "cerrarSesion": "Log out due to inactivity",
            "min5": "5 minutes",
            "min15": "15 minutes",
            "min30": "30 minutes",
            "hora1": "1 hour",
            "nunca": "Never (At your own risk)",
            "auditoria": "Internal Audit",
            "registroActividad": "Activity Log",
            "registroActividadDesc": "Download a detailed log of who logged in, uploaded files, or modified records in the last 30 days.",
            "exportarLog": "Export Log (.CSV)"
        },
        "notificaciones": {
            "comportamiento": "System Behavior",
            "sonido": "Play sound",
            "sonidoDesc": "Plays on critical notifications or P2P chat.",
            "pushWin": "Windows Push Notifications",
            "pushWinDesc": "Shows the notification in the Windows system tray even if the app is minimized.",
            "alertasContables": "Specialized Accounting Alerts",
            "avisoImpuestos": "Notify Tax Deadlines (SRI/SUNAT/DIAN/IRS)",
            "dias3": "3 days before",
            "dias5": "5 days before",
            "dias7": "7 days before",
            "diaMismo": "Same day (Not recommended)",
            "alertaDescuadre": "Reconciliation Mismatch Alert",
            "alertaDescuadreDesc": "Paint red and send urgent notification if the accounting balance differs from the bank."
        },
        "p2p": {
            "sincronizacion": "Local Synchronization (P2P)",
            "autoAceptar": "Automatically accept network files",
            "autoAceptarDesc": "Download directly when receiving from a computer on the same local network.",
            "limiteTransferencia": "Transfer size limit P2P",
            "limite50": "50 MB per file",
            "limite100": "100 MB per file",
            "limiteUnl": "Unlimited (May saturate internal network)",
            "almacenamientoOptimizacion": "Storage & Optimization",
            "comprimirPdf": "Automatically compress receipts",
            "comprimirPdfDesc": "Reduces the size of invoices (PDF) and images to optimize server/disk space.",
            "dirRespaldo": "Local Backup Directory",
            "explorar": "Browse...",
            "dirRespaldoDesc": "Default path to save database backups (OPFS) and office exports."
        },
        "acerca": {
            "versionCore": "Core Version",
            "licenciadoA": "Licensed to",
            "idDispositivo": "Secure Device ID",
            "motorBd": "Database Engine",
            "nativoCifrado": "Native OPFS (Encrypted)",
            "derechos": "© 2026 MakiPartner Software. All rights reserved.",
            "disenado": "Designed exclusively for accounting firms and high-performance tax consultants."
        },
        "marca": {
            "personalizacion": "Brand Customization",
            "personalizacionDesc": "Customize the platform's visual identity to reflect your firm's brand. Changes apply immediately across the interface.",
            "planEmpresarial": "Enterprise Plan:",
            "planEmpresarialDesc": "Your employees will see your firm's name and logo instead of \"MakiPartner\". The base system remains the same.",
            "logoFirma": "Firm Logo",
            "logoCargado": "✓ Logo uploaded — Click to change",
            "subirLogo": "Upload logo (PNG, SVG, JPG)",
            "recomendadoTransparente": "Recommended: transparent background",
            "eliminarLogo": "✕ Remove logo",
            "vistaPrevia": "Sidebar Preview",
            "plataforma": "Platform",
            "nombreFirma": "Firm Name",
            "ejPerez": "Ex: Perez & Associates",
            "reemplazaMaki": "Replaces \"MakiPartner\" in the sidebar and home screen",
            "eslogan": "Slogan / Tagline",
            "ejFirma": "Ex: CERTIFIED ACCOUNTING FIRM",
            "reemplazaContabilidad": "Replaces \"PROFESSIONAL ACCOUNTING\" below the logo",
            "colorPrincipal": "Main Brand Color",
            "guardadaCorectamente": "Brand successfully saved!",
            "aplicarPersonalizacion": "Apply Brand Customization",
            "nota": "Note:",
            "notaDesc": "Name and logo changes are saved locally in this installation. To appear on your employees' computers, you must generate a new installer with these preconfigured values (Full White Label Plan)."
        }
    }
}

with codecs.open("src/i18n/translations.ts", "r", "utf-8") as f:
    content = f.read()

es_str = json.dumps(es, ensure_ascii=False, indent=4)[1:-1].strip() + ","
en_str = json.dumps(en, ensure_ascii=False, indent=4)[1:-1].strip() + ","

es_str = es_str.replace('"configuracion":', 'configuracion:')
en_str = en_str.replace('"configuracion":', 'configuracion:')

# insert ES
idx_es = content.find("    auth: {")
content = content[:idx_es] + es_str + "\n" + content[idx_es:]

# insert EN
idx_en = content.find("    auth: {", idx_es + len(es_str) + 10)
content = content[:idx_en] + en_str + "\n" + content[idx_en:]

with codecs.open("src/i18n/translations.ts", "w", "utf-8") as f:
    f.write(content)

print("Translations updated successfully.")
