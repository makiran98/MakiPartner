import json
import codecs

es = {
    "activos": {
        "titulo": "Activos del Estudio",
        "subtitulo": "Tu inventario propio — equipos, licencias y mobiliario",
        "registrarActivo": "Registrar activo",
        "buscarPlaceholder": "Buscar activo, marca...",
        "noEncontrados": "No se encontraron activos",
        "alertasMant": "{num} mant.",
        "alertasVida": "{num} vida",
        "valorTotal": "${num} en activos",
        "mantVencido": "Mant. vencido {num}d",
        "mantEn": "Mant. en {num}d",
        "vidaUtilVencida": "Vencida",
        "vidaUtilDias": "{num}d",
        "sinAlertas": "✓ Sin alertas",
        "eliminar": "¿Eliminar?",
        
        "categorias": {
            "Laptop": "Laptop",
            "Escritorio": "Escritorio",
            "Impresora": "Impresora",
            "Software": "Software",
            "Mobiliario": "Mobiliario",
            "Otro": "Otro"
        },
        "estados": {
            "Todos": "Todos",
            "Optimo": "Óptimo",
            "En uso": "En uso",
            "Mantenimiento": "Mantenimiento",
            "Obsoleto": "Obsoleto"
        },
        
        "modalDetalle": {
            "viendo": "Viendo",
            "editar": "Editar",
            "alertaMant": "ALERTA DE MANTENIMIENTO",
            "alertaMantVencido": "Vencido hace {num} días — riesgo de fallos.",
            "alertaMantVence": "Vence en {num} días. Programa mantenimiento.",
            "alertaVida": "ALERTA DE VIDA ÚTIL",
            "alertaVidaVencida": "Vida útil vencida. Considera reemplazo o reinversión.",
            "alertaVidaQuedan": "Quedan {num} días de vida útil estimada.",
            "valorCompra": "Valor de compra",
            "valorActual": "Valor actual est.",
            "proxMant": "Próx. mantenimiento",
            "noProg": "No prog.",
            "vencido": "Vencido",
            "enDias": "En {num}d",
            "marca": "Marca",
            "modelo": "Modelo",
            "numSerie": "N° de Serie",
            "estado": "Estado",
            "vidaUtil": "Vida útil (años)",
            "fechaAdquisicion": "Fecha de adquisición",
            "descripcion": "Descripción / Notas",
            "guardarCambios": "Guardar Cambios",
            "categoria": "Categoría",
            "vidaEstimada": "Vida útil estimada",
            "anios": "{num} años",
            "ultimoMant": "Último mantenimiento",
            "sinRegistro": "Sin registro",
            "descTitulo": "Descripción"
        },
        "modalNuevo": {
            "titulo": "Registrar Activo del Estudio",
            "subtitulo": "Equipo, licencia o mobiliario propio del estudio",
            "nombre": "Nombre del activo *",
            "nombrePlaceholder": "Ej. Laptop del Director, Impresora Contable...",
            "categoria": "Categoría",
            "estadoInicial": "Estado inicial",
            "marca": "Marca *",
            "marcaPlaceholder": "Dell, HP, Epson...",
            "modelo": "Modelo",
            "modeloPlaceholder": "XPS 15, L3150...",
            "numSerie": "N° de Serie",
            "numSeriePlaceholder": "SN-XXXXX",
            "cantidad": "Cantidad",
            "valorCompra": "Valor de compra ($)",
            "vidaUtil": "Vida útil (años)",
            "fechaAdquisicion": "Fecha de adquisición",
            "proxMant": "Próx. mantenimiento",
            "descripcion": "Descripción / Notas",
            "descPlaceholder": "RAM, accesorios incluidos, notas importantes...",
            "registrar": "Registrar Activo"
        }
    }
}

en = {
    "activos": {
        "titulo": "Firm Assets",
        "subtitulo": "Your own inventory — equipment, licenses, and furniture",
        "registrarActivo": "Register asset",
        "buscarPlaceholder": "Search asset, brand...",
        "noEncontrados": "No assets found",
        "alertasMant": "{num} maint.",
        "alertasVida": "{num} life",
        "valorTotal": "${num} in assets",
        "mantVencido": "Maint. overdue {num}d",
        "mantEn": "Maint. in {num}d",
        "vidaUtilVencida": "Expired",
        "vidaUtilDias": "{num}d",
        "sinAlertas": "✓ No alerts",
        "eliminar": "Delete?",
        
        "categorias": {
            "Laptop": "Laptop",
            "Escritorio": "Desktop",
            "Impresora": "Printer",
            "Software": "Software",
            "Mobiliario": "Furniture",
            "Otro": "Other"
        },
        "estados": {
            "Todos": "All",
            "Optimo": "Optimal",
            "En uso": "In use",
            "Mantenimiento": "Maintenance",
            "Obsoleto": "Obsolete"
        },
        
        "modalDetalle": {
            "viendo": "Viewing",
            "editar": "Edit",
            "alertaMant": "MAINTENANCE ALERT",
            "alertaMantVencido": "Overdue by {num} days — risk of failure.",
            "alertaMantVence": "Due in {num} days. Schedule maintenance.",
            "alertaVida": "LIFESPAN ALERT",
            "alertaVidaVencida": "Lifespan expired. Consider replacement or reinvestment.",
            "alertaVidaQuedan": "{num} days of estimated lifespan remaining.",
            "valorCompra": "Purchase value",
            "valorActual": "Est. current value",
            "proxMant": "Next maint.",
            "noProg": "Not sched.",
            "vencido": "Overdue",
            "enDias": "In {num}d",
            "marca": "Brand",
            "modelo": "Model",
            "numSerie": "Serial No.",
            "estado": "Status",
            "vidaUtil": "Lifespan (years)",
            "fechaAdquisicion": "Date of acquisition",
            "descripcion": "Description / Notes",
            "guardarCambios": "Save Changes",
            "categoria": "Category",
            "vidaEstimada": "Estimated lifespan",
            "anios": "{num} years",
            "ultimoMant": "Last maintenance",
            "sinRegistro": "No record",
            "descTitulo": "Description"
        },
        "modalNuevo": {
            "titulo": "Register Firm Asset",
            "subtitulo": "Own equipment, license, or furniture of the firm",
            "nombre": "Asset Name *",
            "nombrePlaceholder": "Ex. Director's Laptop, Accounting Printer...",
            "categoria": "Category",
            "estadoInicial": "Initial status",
            "marca": "Brand *",
            "marcaPlaceholder": "Dell, HP, Epson...",
            "modelo": "Model",
            "modeloPlaceholder": "XPS 15, L3150...",
            "numSerie": "Serial No.",
            "numSeriePlaceholder": "SN-XXXXX",
            "cantidad": "Quantity",
            "valorCompra": "Purchase value ($)",
            "vidaUtil": "Lifespan (years)",
            "fechaAdquisicion": "Date of acquisition",
            "proxMant": "Next maintenance",
            "descripcion": "Description / Notes",
            "descPlaceholder": "RAM, accessories included, important notes...",
            "registrar": "Register Asset"
        }
    }
}

with codecs.open("src/i18n/translations.ts", "r", "utf-8") as f:
    content = f.read()

es_str = json.dumps(es, ensure_ascii=False, indent=4)[1:-1].strip() + ","
en_str = json.dumps(en, ensure_ascii=False, indent=4)[1:-1].strip() + ","

es_str = es_str.replace('"activos":', 'activos:')
en_str = en_str.replace('"activos":', 'activos:')

# insert ES
idx_es = content.find("    auth: {")
content = content[:idx_es] + es_str + "\n" + content[idx_es:]

# insert EN
idx_en = content.find("    auth: {", idx_es + len(es_str) + 10)
content = content[:idx_en] + en_str + "\n" + content[idx_en:]

with codecs.open("src/i18n/translations.ts", "w", "utf-8") as f:
    f.write(content)

print("Translations for Activos updated successfully.")
