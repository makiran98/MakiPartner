import codecs
import re

with codecs.open("src/FileManager.tsx", "r", "utf-8") as f:
    content = f.read()

# Add useT import
content = content.replace("import { useEmpresas } from './context/EmpresasContext'",
                          "import { useEmpresas } from './context/EmpresasContext'\nimport { useT } from './context/i18nContext'")


# Add useT to ChatModal
content = content.replace("function ChatModal({ file, onClose }: { file: FileNode; onClose: () => void }) {\n  const [msg, setMsg] = useState('')",
                          "function ChatModal({ file, onClose }: { file: FileNode; onClose: () => void }) {\n  const t = useT()\n  const i = t.fileManager.chat\n  const [msg, setMsg] = useState('')")

# Add useT to PreviewModal
content = content.replace("function PreviewModal({ file, onClose }: { file: FileNode; onClose: () => void }) {\n  const [url, setUrl] = useState('')",
                          "function PreviewModal({ file, onClose }: { file: FileNode; onClose: () => void }) {\n  const t = useT()\n  const i = t.fileManager.preview\n  const [url, setUrl] = useState('')")

# Add useT to FileManager
content = content.replace("export default function FileManager() {\n  const { empresas, activeEmpresaId, setActiveEmpresaId } = useEmpresas()",
                          "export default function FileManager() {\n  const t = useT()\n  const i = t.fileManager\n  const { empresas, activeEmpresaId, setActiveEmpresaId } = useEmpresas()")


# Make substitutions for ChatModal
replacements_chat = {
    "CHAT CON:": "{i.chatCon}",
    "No hay mensajes con {empleado} sobre este documento. Escribe algo para iniciar.": "{i.noHayMensajes.replace('{empleado}', empleado)}",
    "`Mensaje para ${empleado.split(' ')[0]}...`": "i.mensajePara.replace('{empleado}', empleado.split(' ')[0])",
}
for old, new in replacements_chat.items():
    content = content.replace(old, new)


# Make substitutions for PreviewModal
replacements_preview = {
    "Vista previa nativa": "{i.vistaPrevia}",
    "Cargando vista previa segura...": "{i.cargando}",
    "Formato no soportado por el navegador": "{i.noSoportado}",
    "Los archivos <strong>.{ext}</strong> (como Excel o Word) no pueden abrirse nativamente en la web sin descargar el paquete de Office. Para proteger tu memoria, el sistema P2P bloquea visores externos de la nube.": "<span dangerouslySetInnerHTML={{ __html: i.noSoportadoDesc.replace('{ext}', ext) }} />",
    "Por favor, utiliza el botón verde de \\\"Descarga Física\\\" para abrirlo localmente en tu computadora.": "{i.usaBoton}"
}
for old, new in replacements_preview.items():
    content = content.replace(old, new)


# Make substitutions for FileManager
replacements_main = {
    "Red Privada Maki P2P": "{i.redPrivada}",
    "El gestor de archivos no usa la nube. Vincula el directorio de tu disco duro para crear un túnel espejo directo y seguro con las computadoras de tus empleados.": "{i.gestorDesc}",
    "Vincular Disco Local": "{i.vincularDisco}",
    "Contexto Actual": "{i.contextoActual}",
    "Computadora Origen": "{i.computadoraOrigen}",
    "'ENCENDIDA' : 'APAGADA'": "i.encendida : i.apagada",
    "Simular": "{i.simular}",
    'placeholder="Buscar..."': 'placeholder={i.buscar}',
    ">Todos<": ">{i.todos}<",
    ">Facturas<": ">{i.facturas}<",
    ">Retenciones<": ">{i.retenciones}<",
    ">Comprobantes<": ">{i.comprobantes}<",
    "Nombre del Documento / Carpeta": "{i.nombreDocumento}",
    "Auto-Clasificación": "{i.autoClasificacion}",
    "Tamaño (Espejo)": "{i.tamano}",
    "Forzar Copia Local": "{i.forzarCopia}",
    "Acciones": "{i.acciones}",
    "Suelta los archivos aquí para subirlos": "{i.sueltaArchivos}",
    "Cargando directorio...": "{i.cargando}",
    "Esta carpeta está vacía o no hay resultados.": "{i.carpetaVacia}",
    "(Fantasma)": "{i.fantasma}",
    ">Carpeta<": ">{i.carpeta}<",
    ">Documento General<": ">{i.documentoGeneral}<",
    'title="Chat del Documento"': 'title={i.chatDoc}',
    'title="Visor Seguro"': 'title={i.visorSeguro}',
    'title="Renombrar"': 'title={i.renombrar}',
    'title={canDownload ? "Descargar" : "Computadora apagada"}': 'title={canDownload ? i.descargar : i.compApagada}',
    '"La computadora de origen está apagada y no forzaste la copia local de este archivo. Enciéndela para descargar."': "i.alertaDescarga",
    "'Usa Chrome o Edge para esta funcionalidad.'": "i.usaChrome",
}
for old, new in replacements_main.items():
    content = content.replace(old, new)

with codecs.open("src/FileManager.tsx", "w", "utf-8") as f:
    f.write(content)

print("FileManager.tsx updated successfully.")
