import os
from openpyxl import Workbook
from openpyxl.styles import PatternFill, Font, Alignment
from reportlab.lib.pagesizes import landscape, letter
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle

# --- DATOS DEL REPORTE FINAL ---
resultados = [
    {"estado": "✓ VERIFICADO", "cb": "DEP-100", "cc": "F-001", "fb": "01/07/2026", "fc": "01/07/2026", "desc": "COBRO FACTURA 001", "ingresos": 1500.0, "egresos": "", "obs": ""},
    {"estado": "⚠ PARCIAL", "cb": "CHQ-055", "cc": "PAGO-055", "fb": "08/07/2026", "fc": "05/07/2026", "desc": "PAGO PROVEEDOR A", "ingresos": "", "egresos": 500.0, "obs": "Diferencia de 3 días en cobro"},
    {"estado": "✓ VERIFICADO", "cb": "TRF-889", "cc": "TRF-889", "fb": "10/07/2026", "fc": "10/07/2026", "desc": "COBRO FACTURA 002", "ingresos": 3200.0, "egresos": "", "obs": ""},
    {"estado": "✗ FALTANTE CONT.", "cb": "ND-001", "cc": "---", "fb": "15/07/2026", "fc": "---", "desc": "NOTA DE DÉBITO - MANTENIMIENTO", "ingresos": "", "egresos": 25.0, "obs": "Cargo del banco no registrado en contabilidad"},
    {"estado": "✗ FALTANTE CONT.", "cb": "COM-01", "cc": "---", "fb": "16/07/2026", "fc": "---", "desc": "COMISIÓN TRANSFERENCIAS", "ingresos": "", "egresos": 5.5, "obs": "Comisión bancaria"},
    {"estado": "✗ FALTANTE BANCO", "cb": "---", "cc": "CHQ-056", "fb": "---", "fc": "14/07/2026", "desc": "PAGO PROVEEDOR B", "ingresos": "", "egresos": 800.0, "obs": "Cheque entregado, aún no cobrado (Tránsito)"},
    {"estado": "✓ VERIFICADO", "cb": "NOM-07", "cc": "NOM-07", "fb": "25/07/2026", "fc": "25/07/2026", "desc": "TRANSFERENCIA PAGO NÓMINA", "ingresos": "", "egresos": 2500.0, "obs": ""},
]

# ----------------- 1. GENERAR EXCEL -----------------
excel_path = "Reporte_Final_Conciliacion.xlsx"
wb = Workbook()
ws = wb.active
ws.title = "Conciliación Bancaria"

# Título
ws.merge_cells("A1:I2")
ws["A1"] = "REPORTE DE CONCILIACIÓN BANCARIA - MAKI PARTNER"
ws["A1"].font = Font(size=16, bold=True, color="FFFFFF")
ws["A1"].fill = PatternFill(start_color="000000", fill_type="solid")
ws["A1"].alignment = Alignment(horizontal="center", vertical="center")

# Subtítulo
ws.merge_cells("A3:I3")
ws["A3"] = "Generado el: 16/07/2026 | Motor IA Local"
ws["A3"].font = Font(italic=True, color="6B7280")
ws["A3"].alignment = Alignment(horizontal="right")

# Cabeceras
headers = ['ESTADO', 'COMP. BANCO', 'COMP. CONTABLE', 'FECHA BANCO', 'FECHA CONT.', 'DESCRIPCIÓN', 'INGRESOS (+)', 'EGRESOS (-)', 'OBSERVACIONES']
ws.append([]) # Fila 4 vacía
ws.append(headers) # Fila 5
header_row = ws[5]
for cell in header_row:
    cell.font = Font(bold=True, color="FFFFFF")
    cell.fill = PatternFill(start_color="1F2937", fill_type="solid")

# Datos
for r in resultados:
    ws.append([r["estado"], r["cb"], r["cc"], r["fb"], r["fc"], r["desc"], r["ingresos"], r["egresos"], r["obs"]])
    row_idx = ws.max_row
    estado_cell = ws[f"A{row_idx}"]
    
    # Colores
    if "VERIFICADO" in r["estado"]:
        estado_cell.font = Font(color="16A34A", bold=True)
    elif "PARCIAL" in r["estado"]:
        estado_cell.font = Font(color="EA580C", bold=True)
    else:
        estado_cell.font = Font(color="DC2626", bold=True)
        
    # Formato moneda
    if r["ingresos"] != "": ws[f"G{row_idx}"].number_format = '"$"#,##0.00'
    if r["egresos"] != "": ws[f"H{row_idx}"].number_format = '"$"#,##0.00'

# Anchos
for col in ['A', 'B', 'C', 'D', 'E', 'G', 'H']:
    ws.column_dimensions[col].width = 18
ws.column_dimensions['F'].width = 35
ws.column_dimensions['I'].width = 45

wb.save(excel_path)

# ----------------- 2. GENERAR PDF -----------------
pdf_path = "Reporte_Final_Conciliacion.pdf"
doc = SimpleDocTemplate(pdf_path, pagesize=landscape(letter), rightMargin=30, leftMargin=30, topMargin=30, bottomMargin=30)
elements = []
styles = getSampleStyleSheet()

title_style = ParagraphStyle('Title', parent=styles['Heading1'], fontSize=18, textColor=colors.black, spaceAfter=5)
subtitle_style = ParagraphStyle('Sub', parent=styles['Normal'], fontSize=10, textColor=colors.gray, spaceAfter=20)

elements.append(Paragraph("<b>REPORTE DE CONCILIACIÓN BANCARIA</b>", title_style))
elements.append(Paragraph("MAKI PARTNER - Sistema Contable IA Avanzado | Fecha de Emisión: 16/07/2026", subtitle_style))

data = [[
    "ESTADO", "COMP. BANCO", "COMP. CONTABLE", "F. BANCO", "F. CONT.", "DESCRIPCIÓN", "INGRESOS (+)", "EGRESOS (-)", "OBSERVACIONES"
]]

for r in resultados:
    if "VERIFICADO" in r["estado"]: c_state = colors.HexColor("#16A34A")
    elif "PARCIAL" in r["estado"]: c_state = colors.HexColor("#EA580C")
    else: c_state = colors.HexColor("#DC2626")
    
    ing = f"${r['ingresos']:,.2f}" if r['ingresos'] != "" else ""
    egr = f"${r['egresos']:,.2f}" if r['egresos'] != "" else ""
    
    data.append([
        Paragraph(f"<b><font color='{c_state.hexval()}'>{r['estado']}</font></b>", styles['Normal']),
        r["cb"], r["cc"], r["fb"], r["fc"], r["desc"], ing, egr, r["obs"]
    ])

t = Table(data, colWidths=[90, 80, 90, 70, 70, 140, 70, 70, 130])
t.setStyle(TableStyle([
    ('BACKGROUND', (0,0), (-1,0), colors.HexColor("#f3f4f6")),
    ('TEXTCOLOR', (0,0), (-1,0), colors.black),
    ('ALIGN', (0,0), (-1,-1), 'LEFT'),
    ('ALIGN', (6,0), (7,-1), 'RIGHT'),
    ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
    ('BOTTOMPADDING', (0,0), (-1,0), 12),
    ('BACKGROUND', (0,1), (-1,-1), colors.white),
    ('GRID', (0,0), (-1,-1), 1, colors.HexColor("#cccccc")),
    ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
]))

elements.append(t)
doc.build(elements)
print("Archivos exportados generados exitosamente.")
