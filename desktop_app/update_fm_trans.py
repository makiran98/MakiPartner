import json
import codecs

es = {
    "fileManager": {
        "redPrivada": "Red Privada Maki P2P",
        "gestorDesc": "El gestor de archivos no usa la nube. Vincula el directorio de tu disco duro para crear un túnel espejo directo y seguro con las computadoras de tus empleados.",
        "vincularDisco": "Vincular Disco Local",
        "contextoActual": "Contexto Actual",
        "computadoraOrigen": "Computadora Origen",
        "encendida": "ENCENDIDA",
        "apagada": "APAGADA",
        "simular": "Simular",
        "buscar": "Buscar...",
        "todos": "Todos",
        "facturas": "Facturas",
        "retenciones": "Retenciones",
        "comprobantes": "Comprobantes",
        "nombreDocumento": "Nombre del Documento / Carpeta",
        "autoClasificacion": "Auto-Clasificación",
        "tamano": "Tamaño (Espejo)",
        "forzarCopia": "Forzar Copia Local",
        "acciones": "Acciones",
        "sueltaArchivos": "Suelta los archivos aquí para subirlos",
        "cargando": "Cargando directorio...",
        "carpetaVacia": "Esta carpeta está vacía o no hay resultados.",
        "fantasma": "(Fantasma)",
        "carpeta": "Carpeta",
        "documentoGeneral": "Documento General",
        "chatDoc": "Chat del Documento",
        "visorSeguro": "Visor Seguro",
        "renombrar": "Renombrar",
        "descargar": "Descargar",
        "compApagada": "Computadora apagada",
        "alertaDescarga": "La computadora de origen está apagada y no forzaste la copia local de este archivo. Enciéndela para descargar.",
        "usaChrome": "Usa Chrome o Edge para esta funcionalidad.",
        "chat": {
            "chatCon": "CHAT CON:",
            "noHayMensajes": "No hay mensajes con {empleado} sobre este documento. Escribe algo para iniciar.",
            "mensajePara": "Mensaje para {empleado}..."
        },
        "preview": {
            "vistaPrevia": "Vista previa nativa",
            "cargando": "Cargando vista previa segura...",
            "noSoportado": "Formato no soportado por el navegador",
            "noSoportadoDesc": "Los archivos <strong>.{ext}</strong> (como Excel o Word) no pueden abrirse nativamente en la web sin descargar el paquete de Office. Para proteger tu memoria, el sistema P2P bloquea visores externos de la nube.",
            "usaBoton": "Por favor, utiliza el botón verde de \"Descarga Física\" para abrirlo localmente en tu computadora."
        }
    }
}

en = {
    "fileManager": {
        "redPrivada": "Maki P2P Private Network",
        "gestorDesc": "The file manager does not use the cloud. Link your hard drive directory to create a direct and secure mirror tunnel with your employees' computers.",
        "vincularDisco": "Link Local Drive",
        "contextoActual": "Current Context",
        "computadoraOrigen": "Source Computer",
        "encendida": "ON",
        "apagada": "OFF",
        "simular": "Simulate",
        "buscar": "Search...",
        "todos": "All",
        "facturas": "Invoices",
        "retenciones": "Withholdings",
        "comprobantes": "Receipts",
        "nombreDocumento": "Document / Folder Name",
        "autoClasificacion": "Auto-Classification",
        "tamano": "Size (Mirror)",
        "forzarCopia": "Force Local Copy",
        "acciones": "Actions",
        "sueltaArchivos": "Drop files here to upload",
        "cargando": "Loading directory...",
        "carpetaVacia": "This folder is empty or no results found.",
        "fantasma": "(Ghost)",
        "carpeta": "Folder",
        "documentoGeneral": "General Document",
        "chatDoc": "Document Chat",
        "visorSeguro": "Secure Viewer",
        "renombrar": "Rename",
        "descargar": "Download",
        "compApagada": "Computer off",
        "alertaDescarga": "The source computer is turned off and you didn't force a local copy of this file. Turn it on to download.",
        "usaChrome": "Use Chrome or Edge for this feature.",
        "chat": {
            "chatCon": "CHAT WITH:",
            "noHayMensajes": "No messages with {empleado} about this document. Write something to start.",
            "mensajePara": "Message for {empleado}..."
        },
        "preview": {
            "vistaPrevia": "Native preview",
            "cargando": "Loading secure preview...",
            "noSoportado": "Format not supported by browser",
            "noSoportadoDesc": "Files <strong>.{ext}</strong> (like Excel or Word) cannot be opened natively on the web without downloading the Office package. To protect your memory, the P2P system blocks external cloud viewers.",
            "usaBoton": "Please use the green \"Physical Download\" button to open it locally on your computer."
        }
    }
}

with codecs.open("src/i18n/translations.ts", "r", "utf-8") as f:
    content = f.read()

es_str = json.dumps(es, ensure_ascii=False, indent=4)[1:-1].strip() + ","
en_str = json.dumps(en, ensure_ascii=False, indent=4)[1:-1].strip() + ","

es_str = es_str.replace('"fileManager":', 'fileManager:')
en_str = en_str.replace('"fileManager":', 'fileManager:')

# insert ES
idx_es = content.find("    auth: {")
content = content[:idx_es] + es_str + "\n" + content[idx_es:]

# insert EN
idx_en = content.find("    auth: {", idx_es + len(es_str) + 10)
content = content[:idx_en] + en_str + "\n" + content[idx_en:]

with codecs.open("src/i18n/translations.ts", "w", "utf-8") as f:
    f.write(content)

print("Translations for FileManager updated successfully.")
