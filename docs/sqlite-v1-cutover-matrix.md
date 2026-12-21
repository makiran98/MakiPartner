> **OBSOLETO DESDE 2026-12-21.** Este documento se conserva únicamente como antecedente histórico. La referencia operativa vigente es [PLAN-MAESTRO-CORRECCIONES-2026-12-21.md](./PLAN-MAESTRO-CORRECCIONES-2026-12-21.md). No usar sus porcentajes ni estados como situación actual.

# MakiPartner V1 — SQLite cutover matrix

This document is an implementation gate, not a claim that Dexie has been removed.
Electron must use encrypted SQLite as the single source of truth for a module before its Dexie dependency can be removed. Browser builds may retain Dexie.

## Verified Electron SQLite paths

| Area | Current Electron path | Remaining gate |
|---|---|---|
| Bank reconciliation | `ConciliacionBancaria.tsx` branches account and journal reads/writes through `sqliteRecords` | Exercise the full accountant workflow with real statement and ledger files; verify every secondary write path. |
| Study assets | `ActivosEstudio.tsx` uses company-scoped SQLite list/put/add/remove | Verify CRUD, restore, and multi-company switching in packaged Windows build. |
| Archivero configuration | `db/archiveroRepository.ts` uses company-scoped SQLite in Electron | Verify document binary storage and restore separately; binary payloads are not generic SQLite records. |
| Fiscal declaration markers | `db/estadoEventosFiscalesRepository.ts` uses SQLite per company and lazily imports legacy Dexie state | Verify concurrent first-use migration and marker recovery after interrupted startup. |
| RRHH client | `services/rrhhData.ts` migrates and scopes each client-company partition to SQLite | Verify all forms, attachments, approvals, and restore paths in packaged Windows build. |
| RRHH office | `services/rrhhInternalData.ts` migrates office-wide stores to SQLite | Verify all CRUD, approval and restore flows; records must remain outside client-company scope. |
| Inventory client history | `db/inventarioRepository.ts` uses SQLite in Electron | This is not the complete product/stock/lot inventory service migration. |

## Open cutover blockers

### Inventory

- `services/inventoryService.ts` still performs direct Dexie reads, writes and compound transactions for products, warehouses, stock, movements, lots and document idempotency.
- `services/inventoryAdvanced.ts` still performs direct Dexie operations for CSV imports, lot receipts, FEFO dispatch, lot adjustments and accounting configuration.
- `services/inventorySqliteRepository.ts` provides a company-scoped unit of work and atomic SQLite batch commit, but it is not yet wired into those two business services.
- The SQLite inventory batch now rejects `put`/`remove` when the precondition says the row is absent, and rejects duplicate preconditions or multiple mutations of the same key in one batch; this hardens the transaction boundary but does not complete the service cutover.
- Do not route inventory reads to SQLite while related writes remain on Dexie. That would split the source of truth.
- Accounting account/journal stores are deliberately excluded from the inventory batch IPC and need their own atomic accounting workflow.

### Companies and application shell

- `context/EmpresasContext.tsx` now reads the Electron company catalog through the authenticated `getEmpresas` SQLite IPC and refreshes on local/synchronization reload events; browser builds retain the Dexie live query.
- Company writes still mirror to Dexie for legacy consumers, and startup restore still imports missing SQLite companies into Dexie. Dexie is therefore not isolated from the company module yet.
- The company catalog SQLite IPC and the company-scoped logical record store are separate persistence paths; do not assume they are interchangeable.
- Company switching, assignment permissions, host synchronization, lock/delete operations, and startup restore still need automated and packaged-Windows verification.

### Backups and restore

- `db/dexieBackup.ts` remains the legacy Dexie backup/import implementation.
- SQLite, Dexie legacy payloads, RRHH client/office documents and fiscal binary documents require a single verified backup/restore contract.
- Restore staging and journal primitives exist, but production restore adapters and real Windows crash/reopen validation remain gates.
- Keep Dexie migration sources and backups until export/import, rollback, and data-count/hash reconciliation pass.

## Exit criteria before removing Dexie from Electron

1. No active Electron business path reads or writes Dexie for the migrated module.
2. SQLite schema and company scope are tested against the actual Electron record store, not only mocks.
3. Compound operations are atomic and have concurrency preconditions.
4. Legacy migration is idempotent, resumable, and preserves unassigned records without silently assigning them.
5. Binary/document data has a dedicated encrypted storage path and integrity checks.
6. Backup, restore, rollback, and startup recovery pass automated tests.
7. The packaged installer is installed and exercised on a real Windows machine.
8. Only after all modules pass may Dexie be removed from the Electron runtime; browser fallback can remain if web support is retained.

## Current status

The inventory transaction helper and real-SQLite integration tests are groundwork. They do not constitute a completed inventory cutover. The current pull request remains unmerged; `main` is not changed.
