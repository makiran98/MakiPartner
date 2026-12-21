import json
import codecs

es = {
    "equipo": {
        "titulo": "Mi Equipo",
        "subtitulo": "Gestiona los accesos y permisos de los empleados del despacho",
        "agregarEmpleado": "Agregar Empleado",
        "codigoDespacho": "🔑 Código de Despacho (compártelo con tus empleados)",
        "codigoDesc": "Los empleados necesitan este código + su PIN para conectarse la primera vez",
        "copiado": "Copiado!",
        "copiarCodigo": "Copiar Código",
        "admin": "Administrador",
        "jefeDespacho": "Jefe Despacho",
        "accesoTotal": "Acceso Total · Anfitrión del Sistema",
        "empleados": "Empleados",
        "noEmpleados": "No hay empleados registrados aún.",
        "noEmpleadosDesc": "Haz clic en \"Agregar Empleado\" para crear el primero.",
        "permisos": "Permisos:",
        "eliminar": "Eliminar",
        "cancelar": "Cancelar",
        "roles": {
            "asistente": "Asistente Completo",
            "asistenteDesc": "Acceso a todo el despacho excepto configuración",
            "inventario": "Inventario",
            "inventarioDesc": "Solo puede gestionar inventarios de empresas",
            "rrhh": "Rec. Humanos",
            "rrhhDesc": "Gestión de empleados y nómina",
            "conciliador": "Conciliador",
            "conciliadorDesc": "Conciliación bancaria y archivos contables"
        },
        "modal": {
            "titulo": "Agregar Empleado al Equipo",
            "nombre": "Nombre Completo",
            "nombrePlaceholder": "Ej. María Rodríguez",
            "correo": "Correo Electrónico",
            "correoPlaceholder": "empleado@despacho.com",
            "rol": "Rol / Permisos",
            "pin": "PIN de Acceso (4–6 dígitos)",
            "pinPlaceholder": "Ej. 1234",
            "crear": "Crear Empleado y Generar Acceso"
        }
    }
}

en = {
    "equipo": {
        "titulo": "My Team",
        "subtitulo": "Manage access and permissions for firm employees",
        "agregarEmpleado": "Add Employee",
        "codigoDespacho": "🔑 Office Code (share it with your employees)",
        "codigoDesc": "Employees need this code + their PIN to connect the first time",
        "copiado": "Copied!",
        "copiarCodigo": "Copy Code",
        "admin": "Administrator",
        "jefeDespacho": "Office Boss",
        "accesoTotal": "Full Access · System Host",
        "empleados": "Employees",
        "noEmpleados": "No employees registered yet.",
        "noEmpleadosDesc": "Click \"Add Employee\" to create the first one.",
        "permisos": "Permissions:",
        "eliminar": "Remove",
        "cancelar": "Cancel",
        "roles": {
            "asistente": "Full Assistant",
            "asistenteDesc": "Access to entire office except settings",
            "inventario": "Inventory",
            "inventarioDesc": "Can only manage company inventories",
            "rrhh": "Human Resources",
            "rrhhDesc": "Employee and payroll management",
            "conciliador": "Reconciler",
            "conciliadorDesc": "Bank reconciliation and accounting files"
        },
        "modal": {
            "titulo": "Add Employee to Team",
            "nombre": "Full Name",
            "nombrePlaceholder": "Ex. Mary Rodriguez",
            "correo": "Email",
            "correoPlaceholder": "employee@office.com",
            "rol": "Role / Permissions",
            "pin": "Access PIN (4–6 digits)",
            "pinPlaceholder": "Ex. 1234",
            "crear": "Create Employee & Generate Access"
        }
    }
}

with codecs.open("src/i18n/translations.ts", "r", "utf-8") as f:
    content = f.read()

es_str = json.dumps(es, ensure_ascii=False, indent=4)[1:-1].strip() + ","
en_str = json.dumps(en, ensure_ascii=False, indent=4)[1:-1].strip() + ","

es_str = es_str.replace('"equipo":', 'equipo:')
en_str = en_str.replace('"equipo":', 'equipo:')

# insert ES
idx_es = content.find("    auth: {")
content = content[:idx_es] + es_str + "\n" + content[idx_es:]

# insert EN
idx_en = content.find("    auth: {", idx_es + len(es_str) + 10)
content = content[:idx_en] + en_str + "\n" + content[idx_en:]

with codecs.open("src/i18n/translations.ts", "w", "utf-8") as f:
    f.write(content)

print("Translations updated successfully.")
