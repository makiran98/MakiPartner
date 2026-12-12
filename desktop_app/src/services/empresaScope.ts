/** Reglas comunes para impedir que los módulos mezclen registros de empresas distintas. */
export type RegistroConEmpresa = { empresaId?: string | number | null };

export function perteneceAEmpresa<T extends RegistroConEmpresa>(registro: T, empresaId: string | number | null | undefined): boolean {
  if (empresaId === null || empresaId === undefined || empresaId === '') return false;
  if (registro.empresaId === null || registro.empresaId === undefined || registro.empresaId === '') return false;
  return String(registro.empresaId) === String(empresaId);
}

export function filtrarPorEmpresa<T extends RegistroConEmpresa>(registros: readonly T[], empresaId: string | number | null | undefined): T[] {
  if (empresaId === null || empresaId === undefined || empresaId === '') return [];
  return registros.filter(registro => perteneceAEmpresa(registro, empresaId));
}

export function normalizarRucEmpresa(ruc: string | number | null | undefined): string {
  return String(ruc ?? '').replace(/\D/g, '');
}

export function buscarEmpresaDuplicadaPorRuc<T extends { id?: string | number; ruc?: string | number | null }>(
  empresas: readonly T[],
  ruc: string | number | null | undefined,
  empresaActualId?: string | number
): T | undefined {
  const normalizado = normalizarRucEmpresa(ruc);
  if (!normalizado) return undefined;
  return empresas.find(empresa =>
    String(empresa.id ?? '') !== String(empresaActualId ?? '') &&
    normalizarRucEmpresa(empresa.ruc) === normalizado
  );
}
