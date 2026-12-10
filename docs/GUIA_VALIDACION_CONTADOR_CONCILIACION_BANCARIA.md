# Guía de validación de conciliación bancaria para el contador

## Objetivo

Comprobar el comportamiento de la conciliación bancaria de MakiPartner con documentos reales de la empresa, sin sustituir el criterio profesional del contador ni modificar los documentos originales.

Esta guía corresponde a una validación funcional y contable. La aprobación final depende de la revisión del contador.

## Antes de empezar

1. Utilizar una copia de trabajo de los archivos. Conservar intactos los originales.
2. Confirmar que el extracto y el Libro Mayor correspondan a la misma entidad, cuenta bancaria y período.
3. Confirmar que el saldo inicial del extracto corresponda al inicio del período y el saldo final al cierre del mismo período.
4. No compartir extractos, números de cuenta, nombres de clientes, comprobantes ni otra información bancaria sensible por canales no autorizados.
5. Si se prueba en un equipo de trabajo, verificar que exista una copia de seguridad recuperable antes de importar o procesar información.

## Secuencia de validación

### 1. Importación del extracto

- Importar el archivo bancario desde la pantalla de conciliación.
- Confirmar que se identifique el banco cuando el formato lo permita.
- Revisar el total de filas leídas, procesadas, omitidas y pendientes.
- Revisar las advertencias por fechas, importes, cabeceras desconocidas o filas ambiguas.
- Confirmar que las filas omitidas o pendientes estén explicadas y no desaparezcan silenciosamente del diagnóstico.

### 2. Control de saldos

- Revisar el saldo inicial y el saldo final declarados que haya identificado el sistema.
- Compararlos con los valores visibles en el extracto original.
- Revisar créditos, débitos, saldo final calculado y diferencia.
- Si el estado es **requiere revisión**, localizar la diferencia en el documento y determinar su causa.
- Si el estado es **no verificable**, confirmar manualmente los saldos en el documento; no asumir que el cálculo está cuadrado.
- Comprobar que el sistema no haya inferido saldos a partir del primer o último movimiento.
- En archivos con varias hojas, verificar que cada hoja mantenga sus propios movimientos y controles de saldo.

La fórmula de control es: saldo inicial + créditos - débitos = saldo final. La tolerancia automática configurada es de dos centavos; el contador debe evaluar cualquier diferencia según el documento y las reglas contables aplicables.

### 3. Libro Mayor y asignación de cuenta

- Importar el Libro Mayor del mismo período, si corresponde.
- Confirmar que se esté utilizando la cuenta bancaria correcta y su subcuenta.
- Si hay varias subcuentas bancarias, asignar cada archivo a la cuenta que corresponda; no aceptar una asignación automática ambigua.
- Revisar que los movimientos sin código contable o con código no bancario no se incluyan como si fueran de la cuenta bancaria.

### 4. Resultado de conciliación

- Revisar movimientos conciliados, pendientes, parciales, ambiguos y posibles duplicados.
- Comprobar que un movimiento bancario no se utilice dos veces.
- Revisar pagos parciales, comisiones y diferencias de fecha o importe.
- Confirmar que los movimientos dudosos se conserven para revisión y no se eliminen automáticamente.
- Contrastar una muestra de resultados con el extracto y el Libro Mayor originales.

### 5. Reporte Excel

- Exportar el reporte de conciliación.
- Abrir la hoja principal y comprobar que los resultados coincidan con la pantalla.
- Abrir la hoja **Control de saldos**.
- Verificar origen, archivo, banco, hoja, estado, saldos, diferencia, créditos, débitos, filas de origen y observación.
- Confirmar que los casos no verificables o que requieren revisión estén identificados y no aparezcan como correctos.

## Registro de incidencias

Por cada incidencia, anotar sin copiar datos bancarios sensibles:

- Nombre interno o código no sensible del archivo de prueba.
- Tipo de documento y período revisado.
- Pantalla, paso o sección donde ocurrió.
- Resultado esperado y resultado observado.
- Estado mostrado por el sistema.
- Severidad: bloqueante, alta, media o baja.
- Si el caso se pudo reproducir con una copia anonimizada.

No enviar al equipo de desarrollo documentos reales ni datos personales para reportar una incidencia. Si hace falta reproducirla, preparar un ejemplo sintético o anonimizado.

## Criterios para aprobar la prueba del contador

La prueba podrá considerarse aprobada cuando el contador confirme por escrito que:

- La importación conserva la trazabilidad y explica filas omitidas o pendientes.
- Los saldos explícitos se identifican correctamente o se marcan como no verificables.
- Las diferencias de cuadratura se señalan sin alterar los movimientos.
- La cuenta bancaria y el período son los correctos.
- Los resultados conciliados, parciales, duplicados y ambiguos se comportan según lo esperado.
- El reporte Excel coincide con la información revisada en pantalla.
- No quedan incidencias bloqueantes ni altas sin resolver.

## Alcance y límites

- Esta guía no certifica la exactitud contable de los documentos ni sustituye la aprobación del contador.
- La CI y las pruebas automatizadas no equivalen a una prueba con extractos reales.
- La prueba de importación no autoriza al sistema a modificar los documentos fuente ni a crear asientos sin revisión.
- Esta validación no constituye una certificación tributaria ni una validación de declaraciones ante el SRI.
