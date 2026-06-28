import codecs

with codecs.open("src/GestionEquipo.tsx", "r", "utf-8") as f:
    content = f.read()

# Add useT import
content = content.replace("import { useAuth, type User, type RoleType } from './context/AuthContext'", 
                          "import { useAuth, type User, type RoleType } from './context/AuthContext'\nimport { useT } from './context/i18nContext'")

# We need to move ROLES inside ModalNuevoEmpleado and GestionEquipo, or pass translated strings.
# Since ROLES is a constant, let's redefine it inside the components where needed, or we can just replace the ROLES array with a function.
roles_func = """const getRoles = (i: any): { id: RoleType; label: string; desc: string; color: string; icon: React.ReactNode; permisos: string[] }[] => [
  {
    id: 'empleado_full',
    label: i.roles.asistente,
    desc: i.roles.asistenteDesc,
    color: '#00e5ff',
    icon: <UserCheck size={18} />,
    permisos: ['Empresas', 'Conciliación', 'Archivos', 'Inventario', 'RRHH', 'Comunicaciones']
  },
  {
    id: 'empleado_inventario',
    label: i.roles.inventario,
    desc: i.roles.inventarioDesc,
    color: '#f59e0b',
    icon: <Package size={18} />,
    permisos: ['Inventario']
  },
  {
    id: 'empleado_rrhh',
    label: i.roles.rrhh,
    desc: i.roles.rrhhDesc,
    color: '#8a2be2',
    icon: <Users size={18} />,
    permisos: ['RRHH', 'Comunicaciones']
  },
  {
    id: 'empleado_finanzas',
    label: i.roles.conciliador,
    desc: i.roles.conciliadorDesc,
    color: '#22c55e',
    icon: <BarChart3 size={18} />,
    permisos: ['Empresas', 'Conciliación', 'Archivos']
  },
]"""

# Replace the static ROLES array
import re
roles_regex = re.compile(r"const ROLES.*?\]", re.DOTALL)
content = roles_regex.sub(roles_func, content)

# Add useT hook to ModalNuevoEmpleado
content = content.replace("function ModalNuevoEmpleado({ onSave, onClose }: { onSave: (u: User) => void; onClose: () => void }) {\n  const [nombre, setNombre] = useState('')",
                          "function ModalNuevoEmpleado({ onSave, onClose }: { onSave: (u: User) => void; onClose: () => void }) {\n  const t = useT()\n  const i = t.equipo\n  const ROLES = getRoles(i)\n  const [nombre, setNombre] = useState('')")

# Add useT hook to GestionEquipo
content = content.replace("export default function GestionEquipo() {\n  const { team, addTeamMember, removeTeamMember } = useAuth()",
                          "export default function GestionEquipo() {\n  const t = useT()\n  const i = t.equipo\n  const ROLES = getRoles(i)\n  const { team, addTeamMember, removeTeamMember } = useAuth()")

replacements = {
    "Agregar Empleado al Equipo": "{i.modal.titulo}",
    "Nombre Completo": "{i.modal.nombre}",
    'placeholder="Ej. María Rodríguez"': 'placeholder={i.modal.nombrePlaceholder}',
    "Correo Electrónico": "{i.modal.correo}",
    'placeholder="empleado@despacho.com"': 'placeholder={i.modal.correoPlaceholder}',
    "Rol / Permisos": "{i.modal.rol}",
    "PIN de Acceso (4–6 dígitos)": "{i.modal.pin}",
    'placeholder="Ej. 1234"': 'placeholder={i.modal.pinPlaceholder}',
    "Crear Empleado y Generar Acceso": "{i.modal.crear}",
    
    "Mi Equipo": "{i.titulo}",
    "Gestiona los accesos y permisos de los empleados del despacho": "{i.subtitulo}",
    "<span>Agregar Empleado</span>": "<span>{i.agregarEmpleado}</span>",
    "🔑 Código de Despacho (compártelo con tus empleados)": "{i.codigoDespacho}",
    "Los empleados necesitan este código + su PIN para conectarse la primera vez": "{i.codigoDesc}",
    "Copiado!'": "i.copiado",
    "Copiar Código'": "i.copiarCodigo",
    ">Administrador<": ">{i.admin}<",
    "'Jefe Despacho'": "i.jefeDespacho",
    "Acceso Total · Anfitrión del Sistema": "{i.accesoTotal}",
    "Empleados (": "{i.empleados} (",
    "No hay empleados registrados aún.": "{i.noEmpleados}",
    "Haz clic en \\\"Agregar Empleado\\\" para crear el primero.": "{i.noEmpleadosDesc}",
    "Permisos: ": "{i.permisos} ",
    ">Eliminar<": ">{i.eliminar}<",
    ">Cancelar<": ">{i.cancelar}<"
}

for old, new in replacements.items():
    content = content.replace(old, new)

with codecs.open("src/GestionEquipo.tsx", "w", "utf-8") as f:
    f.write(content)

print("Updated GestionEquipo.tsx")
