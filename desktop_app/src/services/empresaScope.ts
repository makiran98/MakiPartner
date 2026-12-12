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
