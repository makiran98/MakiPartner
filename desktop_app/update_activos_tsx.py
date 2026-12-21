import codecs

with codecs.open("src/ActivosEstudio.tsx", "r", "utf-8") as f:
    content = f.read()

# Add useT import
content = content.replace("import { motion, AnimatePresence } from 'framer-motion'",
                          "import { motion, AnimatePresence } from 'framer-motion'\nimport { useT } from './context/i18nContext'")


# Add useT to ModalDetalle
content = content.replace("function ModalDetalle({ activo, onSave, onClose }: { activo: ActivoEstudio; onSave: (a: ActivoEstudio) => void; onClose: () => void }) {\n  const [editMode, setEditMode] = useState(false)",
                          "function ModalDetalle({ activo, onSave, onClose }: { activo: ActivoEstudio; onSave: (a: ActivoEstudio) => void; onClose: () => void }) {\n  const t = useT()\n  const i = t.activos.modalDetalle\n  const [editMode, setEditMode] = useState(false)")

# Add useT to ModalNuevoActivo
content = content.replace("function ModalNuevoActivo({ onSave, onClose }: { onSave: (a: ActivoEstudio) => void; onClose: () => void }) {\n  const [form, setForm] = useState<Partial<ActivoEstudio>>",
                          "function ModalNuevoActivo({ onSave, onClose }: { onSave: (a: ActivoEstudio) => void; onClose: () => void }) {\n  const t = useT()\n  const i = t.activos.modalNuevo\n  const [form, setForm] = useState<Partial<ActivoEstudio>>")

# Add useT to ActivosEstudio
content = content.replace("export default function ActivosEstudio() {\n  const [activos, setActivos] = useState<ActivoEstudio[]>(ACTIVOS_INIT)",
                          "export default function ActivosEstudio() {\n  const t = useT()\n  const i = t.activos\n  const [activos, setActivos] = useState<ActivoEstudio[]>(ACTIVOS_INIT)")

replacements_detalle = {
    "'Viendo' : 'Editar'": "i.viendo : i.editar",
    "ALERTA DE MANTENIMIENTO": "{i.alertaMant}",
    "`Vencido hace ${Math.abs(diasMant)} días — riesgo de fallos.`": "i.alertaMantVencido.replace('{num}', Math.abs(diasMant).toString())",
    "`Vence en ${diasMant} días. Programa mantenimiento.`": "i.alertaMantVence.replace('{num}', diasMant.toString())",
    "ALERTA DE VIDA ÚTIL": "{i.alertaVida}",
    "'Vida útil vencida. Considera reemplazo o reinversión.'": "i.alertaVidaVencida",
    "`Quedan ${diasVida} días de vida útil estimada.`": "i.alertaVidaQuedan.replace('{num}', diasVida.toString())",
    "Valor de compra": "{i.valorCompra}",
    "Valor actual est.": "{i.valorActual}",
    "Próx. mantenimiento": "{i.proxMant}",
    "'No prog.' : diasMant < 0 ? 'Vencido' : `En ${diasMant}d`": "i.noProg : diasMant < 0 ? i.vencido : i.enDias.replace('{num}', diasMant.toString())",
    "Marca": "{i.marca}",
    "Modelo": "{i.modelo}",
    "N° de Serie": "{i.numSerie}",
    "Estado": "{i.estado}",
    "Vida útil (años)": "{i.vidaUtil}",
    "Fecha de adquisición": "{i.fechaAdquisicion}",
    "Descripción / Notas": "{i.descripcion}",
    "Guardar Cambios": "{i.guardarCambios}",
    "Categoría": "{i.categoria}",
    "Vida útil estimada": "{i.vidaEstimada}",
    "`${activo.vidaUtilAnios} años`": "i.anios.replace('{num}', activo.vidaUtilAnios.toString())",
    "Último mantenimiento": "{i.ultimoMant}",
    "'Sin registro'": "i.sinRegistro",
    "Descripción</div>": "{i.descTitulo}</div>"
}

replacements_nuevo = {
    "Registrar Activo del Estudio": "{i.titulo}",
    "Equipo, licencia o mobiliario propio del estudio": "{i.subtitulo}",
    "Nombre del activo *": "{i.nombre}",
    'placeholder="Ej. Laptop del Director, Impresora Contable..."': 'placeholder={i.nombrePlaceholder}',
    ">Categoría<": ">{i.categoria}<",
    ">Estado inicial<": ">{i.estadoInicial}<",
    "Marca *": "{i.marca}",
    'placeholder="Dell, HP, Epson..."': 'placeholder={i.marcaPlaceholder}',
    ">Modelo<": ">{i.modelo}<",
    'placeholder="XPS 15, L3150..."': 'placeholder={i.modeloPlaceholder}',
    ">N° de Serie<": ">{i.numSerie}<",
    'placeholder="SN-XXXXX"': 'placeholder={i.numSeriePlaceholder}',
    ">Cantidad<": ">{i.cantidad}<",
    ">Valor de compra ($)<": ">{i.valorCompra}<",
    ">Vida útil (años)<": ">{i.vidaUtil}<",
    ">Fecha de adquisición<": ">{i.fechaAdquisicion}<",
    ">Próx. mantenimiento<": ">{i.proxMant}<",
    ">Descripción / Notas<": ">{i.descripcion}<",
    'placeholder="RAM, accesorios incluidos, notas importantes..."': 'placeholder={i.descPlaceholder}',
    "Registrar Activo\n": "{i.registrar}\n"
}

replacements_main = {
    "Activos del Estudio": "{i.titulo}",
    "Tu inventario propio — equipos, licencias y mobiliario": "{i.subtitulo}",
    "Registrar activo": "{i.registrarActivo}",
    'placeholder="Buscar activo, marca..."': 'placeholder={i.buscarPlaceholder}',
    "No se encontraron activos": "{i.noEncontrados}",
    "{alertasMant} mant.": "{i.alertasMant.replace('{num}', alertasMant.toString())}",
    "{alertasVida} vida": "{i.alertasVida.replace('{num}', alertasVida.toString())}",
    "${totalValor.toLocaleString()} en activos": "{i.valorTotal.replace('{num}', totalValor.toLocaleString())}",
    "`Mant. vencido ${Math.abs(diasMant)}d`": "i.mantVencido.replace('{num}', Math.abs(diasMant).toString())",
    "`Mant. en ${diasMant}d`": "i.mantEn.replace('{num}', diasMant.toString())",
    "Vida útil: {diasVida < 0 ? 'Vencida' : `${diasVida}d`}": "Vida útil: {diasVida < 0 ? i.vidaUtilVencida : i.vidaUtilDias.replace('{num}', diasVida.toString())}",
    "✓ Sin alertas": "{i.sinAlertas}",
    "¿Eliminar?": "{i.eliminar}"
}

for old, new in replacements_detalle.items():
    content = content.replace(old, new)
for old, new in replacements_nuevo.items():
    content = content.replace(old, new)
for old, new in replacements_main.items():
    content = content.replace(old, new)

# One tricky part:
# <option value="Laptop">Laptop</option><option value="Escritorio">Escritorio</option>
# <option value="Impresora">Impresora</option><option value="Software">Software</option>
# <option value="Mobiliario">Mobiliario</option><option value="Otro">Otro</option>
# We replace the text node with i.categorias.X but keep value as string constant
content = content.replace('<option value="Laptop">Laptop</option>', '<option value="Laptop">{t.activos.categorias.Laptop}</option>')
content = content.replace('<option value="Escritorio">Escritorio</option>', '<option value="Escritorio">{t.activos.categorias.Escritorio}</option>')
content = content.replace('<option value="Impresora">Impresora</option>', '<option value="Impresora">{t.activos.categorias.Impresora}</option>')
content = content.replace('<option value="Software">Software</option>', '<option value="Software">{t.activos.categorias.Software}</option>')
content = content.replace('<option value="Mobiliario">Mobiliario</option>', '<option value="Mobiliario">{t.activos.categorias.Mobiliario}</option>')
content = content.replace('<option value="Otro">Otro</option>', '<option value="Otro">{t.activos.categorias.Otro}</option>')

content = content.replace('<option value="Óptimo">Óptimo</option>', '<option value="Óptimo">{t.activos.estados.Optimo}</option>')
content = content.replace('<option value="En uso">En uso</option>', '<option value="En uso">{t.activos.estados["En uso"]}</option>')
content = content.replace('<option value="Mantenimiento">Mantenimiento</option>', '<option value="Mantenimiento">{t.activos.estados.Mantenimiento}</option>')
content = content.replace('<option value="Obsoleto">Obsoleto</option>', '<option value="Obsoleto">{t.activos.estados.Obsoleto}</option>')
content = content.replace('<option>Óptimo</option>', '<option>Óptimo</option>') # in ModalDetalle it doesn't have value
content = content.replace('<option>En uso</option>', '<option>En uso</option>')
content = content.replace('<option>Mantenimiento</option>', '<option>Mantenimiento</option>')
content = content.replace('<option>Obsoleto</option>', '<option>Obsoleto</option>')

# Fix ModalDetalle options
content = content.replace('<select style={{ ...inputStyle, cursor: \'pointer\' }} value={form.estado} onChange={e => set(\'estado\', e.target.value as EstadoActivo)}>\n                    <option>Óptimo</option><option>En uso</option><option>Mantenimiento</option><option>Obsoleto</option>\n                  </select>',
'<select style={{ ...inputStyle, cursor: \'pointer\' }} value={form.estado} onChange={e => set(\'estado\', e.target.value as EstadoActivo)}>\n                    <option value="Óptimo">{t.activos.estados.Optimo}</option><option value="En uso">{t.activos.estados["En uso"]}</option><option value="Mantenimiento">{t.activos.estados.Mantenimiento}</option><option value="Obsoleto">{t.activos.estados.Obsoleto}</option>\n                  </select>')

# Fix filter labels
content = content.replace(">{e}<", ">{t.activos.estados[e === 'Óptimo' ? 'Optimo' : e]}<")

with codecs.open("src/ActivosEstudio.tsx", "w", "utf-8") as f:
    f.write(content)

print("ActivosEstudio.tsx updated successfully.")
