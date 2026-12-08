import pandas as pd
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas
import os

# --- 1. Generar Excel (Libro Mayor Contable) ---
# Contabilidad interna de la empresa
excel_data = [
    {"Fecha": "2026-07-01", "Concepto": "Cobro Factura 001", "Referencia": "DEP-100", "Cargo": 0.0, "Abono": 1500.0},
    {"Fecha": "2026-07-05", "Concepto": "Pago Proveedor A (Cheque)", "Referencia": "CHQ-055", "Cargo": 500.0, "Abono": 0.0},
    {"Fecha": "2026-07-10", "Concepto": "Cobro Factura 002 (Transferencia)", "Referencia": "TRF-889", "Cargo": 0.0, "Abono": 3200.0},
    {"Fecha": "2026-07-14", "Concepto": "Pago Proveedor B (Cheque no cobrado aún)", "Referencia": "CHQ-056", "Cargo": 800.0, "Abono": 0.0},
    {"Fecha": "2026-07-20", "Concepto": "Cobro Factura 003", "Referencia": "DEP-101", "Cargo": 0.0, "Abono": 1200.0},
    {"Fecha": "2026-07-25", "Concepto": "Pago Nómina", "Referencia": "NOM-07", "Cargo": 2500.0, "Abono": 0.0},
]
df_excel = pd.DataFrame(excel_data)
excel_path = "Libro_Mayor_Demo.xlsx"
df_excel.to_excel(excel_path, index=False)

# --- 2. Generar PDF (Extracto Bancario) ---
# Movimientos reales en el banco
pdf_path = "Extracto_Bancario_Demo.pdf"
c = canvas.Canvas(pdf_path, pagesize=letter)
c.setFont("Helvetica-Bold", 16)
c.drawString(200, 750, "EXTRACTO BANCARIO - BANCO CENTRAL")
c.setFont("Helvetica", 12)
c.drawString(50, 720, "Cuenta: 1234567890 | Período: Julio 2026")

# Dibujar cabecera de tabla
c.setFont("Helvetica-Bold", 10)
y = 680
c.drawString(50, y, "FECHA")
c.drawString(150, y, "DESCRIPCIÓN")
c.drawString(350, y, "RETIROS (-)")
c.drawString(450, y, "DEPÓSITOS (+)")

c.line(50, y - 5, 550, y - 5)

# Datos del banco
bank_data = [
    # Coincidencia perfecta
    ("01/07/2026", "DEPOSITO EN EFECTIVO DEP-100", "", "$1,500.00"),
    # Coincidencia pero cobrado 3 días después en el banco
    ("08/07/2026", "COBRO CHEQUE 055", "$500.00", ""),
    # Coincidencia perfecta
    ("10/07/2026", "TRANSFERENCIA RECIBIDA TRF-889", "", "$3,200.00"),
    # Faltante en Contabilidad (Mantenimiento de cuenta)
    ("15/07/2026", "NOTA DE DEBITO - MANTENIMIENTO", "$25.00", ""),
    # Faltante en Contabilidad (Comisión bancaria)
    ("16/07/2026", "COMISION TRANSFERENCIAS", "$5.50", ""),
    # Coincidencia (un día después)
    ("21/07/2026", "DEPOSITO CHEQUE DEP-101", "", "$1,200.00"),
    # Coincidencia
    ("25/07/2026", "TRANSFERENCIA PAGO NOMINA", "$2,500.00", ""),
    # Faltante en Contabilidad (Ingreso no registrado)
    ("30/07/2026", "TRANSFERENCIA DESCONOCIDA", "", "$450.00"),
]
# Notar que el CHQ-056 ($800) está en contabilidad pero NO en el banco (cheque en tránsito)

c.setFont("Helvetica", 10)
y -= 25
for item in bank_data:
    c.drawString(50, y, item[0])
    c.drawString(150, y, item[1])
    c.drawString(350, y, item[2])
    c.drawString(450, y, item[3])
    y -= 20

c.save()

print(f"Files generated: {os.path.abspath(excel_path)} and {os.path.abspath(pdf_path)}")
