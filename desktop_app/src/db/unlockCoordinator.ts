export interface SqliteUnlockResult {
  ok: boolean
  error?: string
}

export async function unlockDatabases(
  password: string,
  unlockSqlite: ((password: string) => Promise<SqliteUnlockResult>) | undefined,
  unlockDexie: (password: string) => Promise<unknown>,
): Promise<{ ok: true } | { ok: false; sqliteResult: SqliteUnlockResult }> {
  // SQLite is the authoritative password check in Electron. Do not let Dexie
  // observe a rejected password because its key-change callback may migrate data.
  if (unlockSqlite) {
    const sqliteResult = await unlockSqlite(password)
    if (!sqliteResult?.ok) return { ok: false, sqliteResult }
  }

  await unlockDexie(password)
  return { ok: true }
}
