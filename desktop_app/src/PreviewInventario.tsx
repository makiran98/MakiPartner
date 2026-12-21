import { } from 'react'
import { X, FileSpreadsheet, FileText } from 'lucide-react'
import { motion } from 'framer-motion'
import * as xlsx from 'xlsx'
import jsPDF from 'jspdf'
import 'jspdf-autotable'
import { useT } from './context/i18nContext'

// @ts-ignore
import autoTable from 'jspdf-autotable'

export default function PreviewInventario({ activos, onClose }: { activos: any[], onClose: () => void }) {
  const t = useT()
  const inv = (t as any).inventario || {}
  
  const totalValor = activos.reduce((s, a) => {
    const anios = (Date.now() - new Date(a.fechaAdquisicion).getTime()) / (365.25 * 86400000)
    const pct = Math.min(anios / a.vidaUtilAnios, 1)
    const val = Math.max(a.valorCompra * (1 - pct), 0)
    return s + val
  }, 0)

  const exportExcel = () => {
    const data = activos.map(a => {
      const anios = (Date.now() - new Date(a.fechaAdquisicion).getTime()) / (365.25 * 86400000)
      const pct = Math.min(anios / a.vidaUtilAnios, 1)
      const val = Math.max(a.valorCompra * (1 - pct), 0)

      return {
        'N° de serie': a.serial,
        'Nombre': a.nombre,
        'Categoría': a.categoria,
        'Marca/Modelo': `${a.marca} ${a.modelo}`,
        'Fecha Adquisición': new Date(a.fechaAdquisicion).toLocaleDateString(),
        'Valor Compra ($)': a.valorCompra,
        'Valor Actual ($)': val.toFixed(2),
        'Vida Útil (años)': a.vidaUtilAnios,
        'Próximo Mant.': a.proximoMantenimiento ? new Date(a.proximoMantenimiento).toLocaleDateString() : 'N/A',
        'Estado': a.estado,
        'Descripción': a.descripcion
      }
    })

    const worksheet = xlsx.utils.json_to_sheet(data)
    const workbook = xlsx.utils.book_new()
    xlsx.utils.book_append_sheet(workbook, worksheet, "Inventario")
    xlsx.writeFile(workbook, "MakiPartner_Inventario.xlsx")
  }

  const exportPDF = () => {
    const doc = new jsPDF('landscape')
    
    doc.setFontSize(18)
    doc.setTextColor(0, 229, 255)
    doc.text("MakiPartner - Reporte de Inventario", 14, 22)
    
    doc.setFontSize(11)
    doc.setTextColor(100, 100, 100)
    doc.text(`Generado el: ${new Date().toLocaleDateString()}`, 14, 30)
    doc.text(`Total Activos: ${activos.length}`, 14, 36)
    doc.text(`Valor Actual Estimado: $${totalValor.toLocaleString('es-EC', { maximumFractionDigits: 2 })}`, 14, 42)

    const tableColumn = ["S/N", "Nombre", "Categoría", "Marca/Mod.", "Valor Compra", "Valor Act.", "Próx. Mant.", "Estado"]
    const tableRows: string[][] = []

    activos.forEach(a => {
      const anios = (Date.now() - new Date(a.fechaAdquisicion).getTime()) / (365.25 * 86400000)
      const pct = Math.min(anios / a.vidaUtilAnios, 1)
      const val = Math.max(a.valorCompra * (1 - pct), 0)

      const rowData = [
        a.serial,
        a.nombre,
        a.categoria,
        `${a.marca} ${a.modelo}`,
        `$${a.valorCompra.toLocaleString('es-EC', { maximumFractionDigits: 0 })}`,
        `$${val.toFixed(0)}`,
        a.proximoMantenimiento ? new Date(a.proximoMantenimiento).toLocaleDateString('es-EC') : 'N/A',
        a.estado
      ]
      tableRows.push(rowData)
    })

    autoTable(doc, {
      head: [tableColumn],
      body: tableRows,
      startY: 50,
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [0, 229, 255], textColor: [0, 0, 0] },
      alternateRowStyles: { fillColor: [240, 240, 240] }
    })

    doc.save("MakiPartner_Inventario.pdf")
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
      <motion.div initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} style={{ background: '#e0e0e0', borderRadius: 12, width: '100%', maxWidth: 900, height: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 0 50px rgba(0,170,255,0.2)' }}>
        
        {/* Toolbar */}
        <div style={{ background: '#1a1d2d', padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(0,170,255,0.2)' }}>
          <h2 style={{ color: '#fff', fontSize: 18, fontWeight: 700, margin: 0 }}>{inv.vistaPrevia || 'Vista Previa de Reporte'}</h2>
          <div style={{ display: 'flex', gap: 12 }}>
            <button onClick={exportPDF} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#ff003c', border: 'none', color: '#fff', padding: '8px 16px', borderRadius: 6, fontWeight: 600, cursor: 'pointer' }}>
              <FileText size={16} /> {inv.descargarPDF || 'Descargar PDF'}
            </button>
            <button onClick={exportExcel} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#22c55e', border: 'none', color: '#fff', padding: '8px 16px', borderRadius: 6, fontWeight: 600, cursor: 'pointer' }}>
              <FileSpreadsheet size={16} /> {inv.descargarExcel || 'Descargar Excel'}
            </button>
            <button onClick={onClose} style={{ background: 'transparent', border: '1px solid #4b5563', color: '#9ca3af', padding: '8px 12px', borderRadius: 6, cursor: 'pointer', marginLeft: 12 }}>
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Paper Preview */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '40px', display: 'flex', justifyContent: 'center', background: '#374151' }}>
          <div style={{ background: '#fff', width: '210mm', minHeight: '297mm', padding: '20mm', boxShadow: '0 10px 30px rgba(0,0,0,0.3)', color: '#000' }}>
            
            <div style={{ borderBottom: '2px solid #00aaff', paddingBottom: 16, marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
              <div>
                <h1 style={{ margin: 0, color: '#1a1d2d', fontSize: 24, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '-0.5px' }}>MakiPartner</h1>
                <div style={{ color: '#6b7280', fontSize: 12, marginTop: 4 }}>{inv.reporteInventario || 'Reporte de Inventario de Activos'}</div>
              </div>
              <div style={{ textAlign: 'right', fontSize: 11, color: '#4b5563' }}>
                <div>{inv.fechaEmision || 'Fecha de emisión'}: {new Date().toLocaleDateString(t.common?.locale || 'es-EC')}</div>
                <div>{inv.activosListados || 'Activos listados'}: {activos.length}</div>
              </div>
            </div>

            <div style={{ marginBottom: 30, background: '#f3f4f6', padding: '16px', borderRadius: 8 }}>
              <div style={{ fontSize: 11, color: '#6b7280', textTransform: 'uppercase', fontWeight: 700, marginBottom: 4 }}>{inv.resumenValoracion || 'Asset Valuation Summary'}</div>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#22c55e' }}>${totalValor.toLocaleString(t.common?.locale || 'es-EC', { maximumFractionDigits: 2 })} USD</div>
              <div style={{ fontSize: 12, color: '#4b5563' }}>{inv.valorActualDepreciado || 'Current total depreciated value'}</div>
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }}>
              <thead>
                <tr style={{ background: '#1a1d2d', color: '#fff' }}>
                  <th style={{ padding: '8px', textAlign: 'left', fontWeight: 600 }}>S/N</th>
                  <th style={{ padding: '8px', textAlign: 'left', fontWeight: 600 }}>{inv.descripcion || 'Description'}</th>
                  <th style={{ padding: '8px', textAlign: 'left', fontWeight: 600 }}>{inv.categoria || 'Category'}</th>
                  <th style={{ padding: '8px', textAlign: 'right', fontWeight: 600 }}>{inv.valorCompra || 'Purchase Value'}</th>
                  <th style={{ padding: '8px', textAlign: 'right', fontWeight: 600 }}>{inv.valorActual || 'Current Value'}</th>
                  <th style={{ padding: '8px', textAlign: 'center', fontWeight: 600 }}>{inv.proxMant || 'Next Maint.'}</th>
                  <th style={{ padding: '8px', textAlign: 'center', fontWeight: 600 }}>{inv.estado || 'Status'}</th>
                </tr>
              </thead>
              <tbody>
                {activos.map((a, i) => {
                  const anios = (Date.now() - new Date(a.fechaAdquisicion).getTime()) / (365.25 * 86400000)
                  const pct = Math.min(anios / a.vidaUtilAnios, 1)
                  const val = Math.max(a.valorCompra * (1 - pct), 0)
                  return (
                    <tr key={a.id} style={{ borderBottom: '1px solid #e5e7eb', background: i % 2 === 0 ? '#fff' : '#f9fafb' }}>
                      <td style={{ padding: '8px', color: '#6b7280', fontSize: 9 }}>{a.serial}</td>
                      <td style={{ padding: '8px' }}>
                        <div style={{ fontWeight: 600, color: '#111827' }}>{a.nombre}</div>
                        <div style={{ fontSize: 9, color: '#6b7280' }}>{a.marca} {a.modelo}</div>
                      </td>
                      <td style={{ padding: '8px' }}>
                        <span style={{ fontSize: 9, background: '#f3f4f6', padding: '2px 6px', borderRadius: 4, color: '#374151' }}>{a.categoria}</span>
                      </td>
                      <td style={{ padding: '8px', textAlign: 'right', color: '#6b7280' }}>${a.valorCompra.toLocaleString('es-EC', { maximumFractionDigits: 0 })}</td>
                      <td style={{ padding: '8px', textAlign: 'right', fontWeight: 700, color: '#22c55e' }}>${val.toLocaleString('es-EC', { maximumFractionDigits: 0 })}</td>
                      <td style={{ padding: '8px', textAlign: 'center', fontSize: 9, color: a.proximoMantenimiento ? (new Date(a.proximoMantenimiento) < new Date() ? '#dc2626' : '#6b7280') : '#9ca3af' }}>
                        {a.proximoMantenimiento ? new Date(a.proximoMantenimiento).toLocaleDateString('es-EC') : '—'}
                      </td>
                      <td style={{ padding: '8px', textAlign: 'center' }}>
                        <span style={{ background: a.estado === 'Óptimo' ? '#dcfce7' : a.estado === 'En uso' ? '#cffafe' : '#fef3c7', color: a.estado === 'Óptimo' ? '#166534' : a.estado === 'En uso' ? '#164e63' : '#92400e', padding: '2px 6px', borderRadius: 4, fontSize: 9, fontWeight: 700 }}>
                          {a.estado}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>

            <div style={{ marginTop: 40, textAlign: 'center', color: '#9ca3af', fontSize: 10 }}>
              Documento generado automáticamente por MakiPartner - Sistema de Contabilidad Profesional.
            </div>

          </div>
        </div>

      </motion.div>
    </div>
  )
}
