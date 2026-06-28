import re
import codecs

with codecs.open("src/Configuracion.tsx", "r", "utf-8") as f:
    content = f.read()

# Add useT import
content = content.replace("import { useConfig } from './context/ConfigContext'", 
                          "import { useConfig } from './context/ConfigContext'\nimport { useT } from './context/i18nContext'")

# Add useT hook
content = content.replace("  const { config, updateConfig } = useConfig()",
                          "  const { config, updateConfig } = useConfig()\n  const t = useT()\n  const i = t.configuracion")

# Replacements mapping
replacements = {
    "Configuración Enterprise": "{i.titulo}",
    "Ajustes avanzados para tu firma contable": "{i.subtitulo}",
    "label: 'General'": "label: i.tabs.general",
    "label: 'Privacidad y Seguridad'": "label: i.tabs.seguridad",
    "label: 'Notificaciones'": "label: i.tabs.notificaciones",
    "label: 'Red y Archivos'": "label: i.tabs.p2p",
    "label: 'Marca Empresarial'": "label: i.tabs.marca",
    "label: 'Acerca de MakiPartner'": "label: i.tabs.acerca",
    
    # General
    "Interfaz y Sistema": "{i.general.interfazSistema}",
    "Tema Visual": "{i.general.temaVisual}",
    "Modo Oscuro (Recomendado)": "{i.general.temaOscuro}",
    "Modo Claro": "{i.general.temaClaro}",
    "Alto Contraste": "{i.general.temaHC}",
    "Inicio del Sistema": "{i.general.inicioSistema}",
    "Ejecutar al iniciar Windows": "{i.general.ejecutarWindows}",
    "Idioma e Identidad": "{i.general.idiomaIdentidad}",
    "Idioma de la Aplicación": "{i.general.idiomaApp}",
    "Español (Latinoamérica)": "{i.general.es}",
    "Inglés (US)": "{i.general.en}",
    "Clave de Activación (PRO)": "{i.general.clavePro}",
    "Comprar": "{i.general.comprar}",
    "Formato de Fecha y Exportaciones": "{i.general.formatoFechaExport}",
    
    # Seguridad
    "Control de Visibilidad": "{i.seguridad.controlVisibilidad}",
    "Modo Discreto por defecto": "{i.seguridad.modoDiscreto}",
    "Oculta saldos, ingresos y montos en la pantalla principal. Haz hover para verlos. Ideal si hay clientes cerca.": "{i.seguridad.modoDiscretoDesc}",
    "Acceso al Sistema": "{i.seguridad.accesoSistema}",
    "Autenticación en Dos Pasos (2FA)": "{i.seguridad.dosfa}",
    "Exige un código de Google Authenticator al abrir la app.": "{i.seguridad.dosfaDesc}",
    "Cerrar sesión por inactividad": "{i.seguridad.cerrarSesion}",
    "5 minutos": "{i.seguridad.min5}",
    "15 minutos": "{i.seguridad.min15}",
    "30 minutos": "{i.seguridad.min30}",
    "1 hora": "{i.seguridad.hora1}",
    "Nunca (Bajo tu propio riesgo)": "{i.seguridad.nunca}",
    "Auditoría Interna": "{i.seguridad.auditoria}",
    "Registro de Actividad": "{i.seguridad.registroActividad}",
    "Descarga un log detallado de quién inició sesión, subió archivos o modificó registros en los últimos 30 días.": "{i.seguridad.registroActividadDesc}",
    "Exportar Log (.CSV)": "{i.seguridad.exportarLog}",
    
    # Notificaciones
    "Comportamiento del Sistema": "{i.notificaciones.comportamiento}",
    "Reproducir sonido": "{i.notificaciones.sonido}",
    "Suena en notificaciones críticas o de chat P2P.": "{i.notificaciones.sonidoDesc}",
    "Push Notifications en Windows": "{i.notificaciones.pushWin}",
    "Muestra la notificación en el área de sistema de Windows aunque la app esté minimizada.": "{i.notificaciones.pushWinDesc}",
    "Alertas Contables Especializadas": "{i.notificaciones.alertasContables}",
    "Avisar Vencimiento de Impuestos (SRI/SUNAT)": "{i.notificaciones.avisoImpuestos}",
    "3 días antes": "{i.notificaciones.dias3}",
    "5 días antes": "{i.notificaciones.dias5}",
    "7 días antes": "{i.notificaciones.dias7}",
    "El mismo día (No recomendado)": "{i.notificaciones.diaMismo}",
    "Alerta de descuadre en Conciliación": "{i.notificaciones.alertaDescuadre}",
    "Pintar de rojo y enviar notificación urgente si el saldo contable difiere del bancario.": "{i.notificaciones.alertaDescuadreDesc}",
    
    # P2P
    "Sincronización Local (P2P)": "{i.p2p.sincronizacion}",
    "Aceptar archivos de red automáticamente": "{i.p2p.autoAceptar}",
    "Descargar directamente al recibir desde un equipo de la misma red local.": "{i.p2p.autoAceptarDesc}",
    "Límite de tamaño por transferencia P2P": "{i.p2p.limiteTransferencia}",
    "50 MB por archivo": "{i.p2p.limite50}",
    "100 MB por archivo": "{i.p2p.limite100}",
    "Ilimitado (Puede saturar la red interna)": "{i.p2p.limiteUnl}",
    "Almacenamiento & Optimización": "{i.p2p.almacenamientoOptimizacion}",
    "Comprimir comprobantes automáticamente": "{i.p2p.comprimirPdf}",
    "Reduce el peso de facturas (PDF) e imágenes para optimizar espacio en el servidor/disco.": "{i.p2p.comprimirPdfDesc}",
    "Directorio de Respaldo Local": "{i.p2p.dirRespaldo}",
    "Explorar...": "{i.p2p.explorar}",
    "Ruta predeterminada para guardar copias de seguridad de la base de datos (OPFS) y exportaciones del despacho.": "{i.p2p.dirRespaldoDesc}",
    
    # Acerca
    "Versión del Core": "{i.acerca.versionCore}",
    "Licenciado a": "{i.acerca.licenciadoA}",
    "ID de Dispositivo Seguro": "{i.acerca.idDispositivo}",
    "Motor de Base de Datos": "{i.acerca.motorBd}",
    "OPFS Nativo (Cifrado)": "{i.acerca.nativoCifrado}",
    "© 2026 MakiPartner Software. Todos los derechos reservados.": "{i.acerca.derechos}",
    "Diseñado exclusivamente para firmas contables y consultores tributarios de alto rendimiento.": "{i.acerca.disenado}",
    
    # Marca
    "Personalización de Marca": "{i.marca.personalizacion}",
    "Personaliza la identidad visual de la plataforma para que refleje la marca de tu firma. Los cambios se aplican inmediatamente en toda la interfaz.": "{i.marca.personalizacionDesc}",
    "Plan Empresarial:": "{i.marca.planEmpresarial}",
    "Tus empleados verán el nombre y logo de tu firma en lugar de \\\"MakiPartner\\\". El sistema base sigue siendo el mismo.": "{i.marca.planEmpresarialDesc}",
    "Logo de la Firma": "{i.marca.logoFirma}",
    "✓ Logo cargado — Click para cambiar": "{i.marca.logoCargado}",
    "Subir logo (PNG, SVG, JPG)": "{i.marca.subirLogo}",
    "Recomendado: fondo transparente": "{i.marca.recomendadoTransparente}",
    "✕ Eliminar logo": "{i.marca.eliminarLogo}",
    "Vista Previa del Sidebar": "{i.marca.vistaPrevia}",
    ">Plataforma<": ">{i.marca.plataforma}<",
    "Nombre de la Firma": "{i.marca.nombreFirma}",
    "Ej: Pérez & Asociados": "{i.marca.ejPerez}",
    "Reemplaza \\\"MakiPartner\\\" en el sidebar y la pantalla de inicio": "{i.marca.reemplazaMaki}",
    "Eslogan / Tagline": "{i.marca.eslogan}",
    "Ej: FIRMA CONTABLE CERTIFICADA": "{i.marca.ejFirma}",
    "Reemplaza \\\"CONTABILIDAD PROFESIONAL\\\" bajo el logo": "{i.marca.reemplazaContabilidad}",
    "Color Principal de la Marca": "{i.marca.colorPrincipal}",
    "¡Marca guardada correctamente!": "{i.marca.guardadaCorectamente}",
    "Aplicar Personalización de Marca": "{i.marca.aplicarPersonalizacion}",
    "Nota:": "{i.marca.nota}",
    "Los cambios de nombre y logo se guardan localmente en esta instalación. Para que aparezcan en las computadoras de tus empleados, deberás generar un nuevo instalador con estos valores preconfigurados (Plan White Label completo).": "{i.marca.notaDesc}",
}

for old, new in replacements.items():
    content = content.replace(old, new)

# Some special cases for HTML elements:
content = content.replace('placeholder="{i.marca.ejPerez}"', 'placeholder={i.marca.ejPerez}')
content = content.replace('placeholder="{i.marca.ejFirma}"', 'placeholder={i.marca.ejFirma}')

with codecs.open("src/Configuracion.tsx", "w", "utf-8") as f:
    f.write(content)

print("Updated Configuracion.tsx")
