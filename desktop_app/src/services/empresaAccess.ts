/**
 * Política de aislamiento multiempresa para los paquetes P2P.
 *
 * Regla de seguridad: acceso denegado por defecto. Solo se comparte un registro
 * cuando su empresaId está presente y pertenece a la cartera autorizada.
 * Las empresas se identifican por ID, nunca por nombre o RUC.
 */
export type DumpTable = {
  name?: string;
  rowCount?: number;
  [key: string]: unknown;
};
export type DumpRows = {
  tableName?: string;
  rows?: unknown[];
  [key: string]: unknown;
};
export type DexieDump = {
  data?: {
    tables?: DumpTable[];
    data?: DumpRows[];
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

const normalizarId = (value: unknown): string | null => {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const id = String(value).trim();
  return id ? id : null;
};

const EMPRESA_ID_TABLES = new Set([
  'activosEstudio',
  'empleadosCliente',
  'inventarioCliente',
  'vacacionesCliente',
  'referenciasCliente',
  'archiveroDocumentos',
  'archiveroConfig',
  'cuentasContables',
  'asientosContables',
  'cobrosPagos',
  'inventarioProductos',
  'inventarioBodegas',
  'inventarioMovimientos',
  'inventarioExistencias',
  'inventarioOperaciones',
  'inventarioLotes',
  'inventarioConfigContable',
  'inventarioFacturasOCR',
]);

/** Filtra el dump de Dexie completo antes de transmitirlo al colaborador. */
export function filtrarDumpPorCartera<T extends DexieDump>(
  dump: T,
  empresaIds: readonly (string | number)[],
): T {
  const allowed = new Set(empresaIds.map(normalizarId).filter((id): id is string => !!id));
  const data = dump?.data;
  if (!data || !Array.isArray(data.tables) || !Array.isArray(data.data)) {
    throw new Error('Formato Dexie no válido para aplicar permisos por empresa');
  }

  const rowsByTable = new Map(data.data.map(table => [table.tableName, table]));
  const idsEmpresas = new Set<string>();
  const empresasTable = rowsByTable.get('empresas');
  for (const row of empresasTable?.rows ?? []) {
    if (!row || typeof row !== 'object') continue;
    const id = normalizarId((row as Record<string, unknown>).id);
    if (id && allowed.has(id)) idsEmpresas.add(id);
  }

  const filteredData = data.data.map(table => {
    const name = table.tableName || '';
    const rows = Array.isArray(table.rows) ? table.rows : [];
    let safeRows: unknown[] = [];

    if (name === 'empresas') {
      safeRows = rows.filter(row => {
        if (!row || typeof row !== 'object') return false;
        const id = normalizarId((row as Record<string, unknown>).id);
        return !!id && idsEmpresas.has(id);
      });
    } else if (name === 'eventosFiscales') {
      safeRows = rows.flatMap(row => {
        if (!row || typeof row !== 'object') return [];
        const item = row as Record<string, unknown>;
        if (!Array.isArray(item.clientesIds)) return [];
        const clientesIds = item.clientesIds
          .map(normalizarId)
          .filter((id): id is string => !!id && idsEmpresas.has(id));
        if (!clientesIds.length) return [];
        const declaradoPor = item.declaradoPor && typeof item.declaradoPor === 'object'
          ? Object.fromEntries(Object.entries(item.declaradoPor as Record<string, unknown>)
              .filter(([id]) => idsEmpresas.has(id)))
          : {};
        return [{ ...item, clientesIds, declaradoPor }];
      });
    } else if (EMPRESA_ID_TABLES.has(name)) {
      safeRows = rows.filter(row => {
        if (!row || typeof row !== 'object') return false;
        const id = normalizarId((row as Record<string, unknown>).empresaId);
        return !!id && idsEmpresas.has(id);
      });
    }
    // Tablas desconocidas, de identidad, configuración o registros sin empresaId
    // quedan fuera. Nunca se interpreta ausencia de empresaId como acceso global.
    return { ...table, rows: safeRows };
  });

  const filteredTables = data.tables.map(table => {
    const matching = filteredData.find(item => item.tableName === table.name);
    return { ...table, rowCount: matching?.rows?.length ?? 0 };
  });

  return {
    ...dump,
    data: { ...data, tables: filteredTables, data: filteredData },
  } as T;
}

/** Autoriza mutaciones sobre registros que ya incluyen una empresa explícita. */
export function puedeMutarRegistroDeEmpresa(
  table: string,
  row: unknown,
  empresaIds: readonly (string | number)[],
): boolean {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return false;
  const allowed = new Set(empresaIds.map(normalizarId).filter((id): id is string => !!id));
  const value = row as Record<string, unknown>;
  if (table === 'empresas') {
    const id = normalizarId(value.id);
    return !!id && allowed.has(id);
  }
  if (!EMPRESA_ID_TABLES.has(table)) return false;
  const empresaId = normalizarId(value.empresaId);
  return !!empresaId && allowed.has(empresaId);
}


/** Valida que una ruta relativa de Archivero pertenezca a una carpeta cliente asignada. */
export function puedeAccederRutaEmpresa(
  subdir: unknown,
  empresas: readonly { nombre?: unknown; ruc?: unknown }[],
): boolean {
  if (typeof subdir !== 'string' || !subdir.trim()) return false;
  const normalized = subdir.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const segments = normalized.split('/');
  if (segments.some(segment => !segment || segment === '.' || segment === '..' || segment.includes(':'))) return false;
  const root = segments[0].normalize('NFKC').trim().toLocaleLowerCase();
  if (!root) return false;
  return empresas.some(empresa => {
    const nombre = typeof empresa.nombre === 'string' ? empresa.nombre.normalize('NFKC').trim().toLocaleLowerCase() : '';
    const ruc = typeof empresa.ruc === 'string' ? empresa.ruc.replace(/\\D/g, '') : '';
    return (!!nombre && root === nombre) || (!!ruc && root === ruc);
  });
}

/** En el nivel raíz solo expone carpetas de clientes incluidos en la cartera. */
export function filtrarCarpetasPorCartera<T extends { name?: unknown; kind?: unknown }>(
  nodes: readonly T[],
  empresas: readonly { nombre?: unknown; ruc?: unknown }[],
): T[] {
  const allowed = new Set<string>();
  for (const empresa of empresas) {
    if (typeof empresa.nombre === 'string' && empresa.nombre.trim()) {
      allowed.add(empresa.nombre.normalize('NFKC').trim().toLocaleLowerCase());
    }
    if (typeof empresa.ruc === 'string') {
      const ruc = empresa.ruc.replace(/\\D/g, '');
      if (ruc) allowed.add(ruc);
    }
  }
  return nodes.filter(node => {
    if (node.kind !== 'directory' || typeof node.name !== 'string') return false;
    const name = node.name.normalize('NFKC').trim().toLocaleLowerCase();
    return allowed.has(name) || allowed.has(name.replace(/\\D/g, ''));
  });
}

/** Impide nombres de archivo que puedan escapar de la carpeta autorizada. */
export function esNombreArchivoSeguro(name: unknown): name is string {
  return typeof name === 'string' && !!name.trim() && name !== '.' && name !== '..'
    && !/[\\\\/\\u0000-\\u001f:]/.test(name) && name.trim() === name;
}
