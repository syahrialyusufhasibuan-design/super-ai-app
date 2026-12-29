import { NextRequest } from 'next/server';
import mysql from 'mysql2/promise';
import Database from 'better-sqlite3';
import { bodyJson } from '@/lib/server-utils';
import { rateLimit, tooMany } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface MysqlConfig {
  engine: 'mysql';
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

interface SqliteConfig {
  engine: 'sqlite';
  file: string;
}

type DbConfig = MysqlConfig | SqliteConfig;

interface ColumnInfo {
  Field: string;
  Type: string;
  Null: string;
  Key: string;
  Default: string | null;
  Extra: string;
}

interface DbSession {
  close(): Promise<void>;
  testInfo(): Promise<{ version: string; database: string }>;
  databases(): Promise<string[]>;
  tables(): Promise<string[]>;
  tableData(table: string, limit: number, offset: number): Promise<{ rows: unknown[]; columns: ColumnInfo[]; total: number }>;
  query(sql: string): Promise<{ rows?: unknown[]; fields?: string[]; result?: unknown }>;
  insert(table: string, data: Record<string, unknown>): Promise<unknown>;
  update(table: string, data: Record<string, unknown>, where: Record<string, unknown>): Promise<unknown>;
  remove(table: string, where: Record<string, unknown>): Promise<unknown>;
}

function parseConfig(raw: unknown): DbConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o.engine === 'sqlite') {
    const file = typeof o.file === 'string' ? o.file.trim() : '';
    return file ? { engine: 'sqlite', file } : null;
  }
  const host = typeof o.host === 'string' ? o.host.trim() : '';
  const user = typeof o.user === 'string' ? o.user.trim() : '';
  const database = typeof o.database === 'string' ? o.database.trim() : '';
  const port = typeof o.port === 'number' ? o.port : (typeof o.port === 'string' ? Number(o.port) : 3306);
  const password = typeof o.password === 'string' ? o.password : '';
  if (!host || !user) return null;
  return { engine: 'mysql', host, port: port || 3306, user, password, database };
}

/** Nama tabel/kolom dibungkus backtick; backtick di dalam nama dibuang. Berlaku untuk MySQL dan SQLite. */
const quote = (name: string) => `\`${name.replace(/`/g, '')}\``;

function listOf(rows: Record<string, unknown>[]): string[] {
  const key = Object.keys(rows[0] || {})[0];
  return key ? rows.map((r) => String(r[key])) : [];
}

function insertParts(table: string, data: Record<string, unknown>) {
  const entries = Object.entries(data);
  return {
    sql: `INSERT INTO ${quote(table)} (${entries.map(([c]) => quote(c)).join(', ')}) VALUES (${entries.map(() => '?').join(', ')})`,
    values: entries.map(([, v]) => v),
  };
}

function updateParts(table: string, data: Record<string, unknown>, where: Record<string, unknown>) {
  const entries = Object.entries(data);
  const whereEntries = Object.entries(where);
  return {
    sql: `UPDATE ${quote(table)} SET ${entries.map(([c]) => `${quote(c)} = ?`).join(', ')} WHERE ${whereEntries.map(([c]) => `${quote(c)} = ?`).join(' AND ')}`,
    values: [...entries.map(([, v]) => v), ...whereEntries.map(([, v]) => v)],
  };
}

function deleteParts(table: string, where: Record<string, unknown>) {
  const entries = Object.entries(where);
  return {
    sql: `DELETE FROM ${quote(table)} WHERE ${entries.map(([c]) => `${quote(c)} = ?`).join(' AND ')}`,
    values: entries.map(([, v]) => v),
  };
}

async function openMysql(cfg: MysqlConfig): Promise<DbSession> {
  const conn = await mysql.createConnection({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database || undefined,
    connectTimeout: 10_000,
  });
  const all = async <T>(sql: string, params?: unknown[]) => (await conn.query(sql, params))[0] as T[];
  return {
    async close() {
      await conn.end().catch(() => {});
    },
    async testInfo() {
      const [row] = await all<Record<string, unknown>>('SELECT VERSION() AS version, DATABASE() AS db');
      return { version: row?.version ? String(row.version) : '', database: row?.db ? String(row.db) : '' };
    },
    async databases() {
      return listOf(await all<Record<string, unknown>>('SHOW DATABASES'));
    },
    async tables() {
      return listOf(await all<Record<string, unknown>>('SHOW TABLES'));
    },
    async tableData(table, limit, offset) {
      const [count] = await all<{ total?: number }>(`SELECT COUNT(*) AS total FROM ${quote(table)}`);
      const rows = await all<Record<string, unknown>>(`SELECT * FROM ${quote(table)} LIMIT ? OFFSET ?`, [limit, offset]);
      const columns = await all<ColumnInfo>(`DESCRIBE ${quote(table)}`);
      return { rows, columns, total: Number(count?.total) || 0 };
    },
    async query(sql) {
      const [rows, fields] = await conn.query(sql);
      if (Array.isArray(rows)) {
        return {
          rows: rows as unknown[],
          fields: (fields as { name?: string }[] | undefined)?.map((f) => String(f.name ?? '')) ?? [],
        };
      }
      return { result: rows };
    },
    async insert(table, data) {
      const { sql, values } = insertParts(table, data);
      const [result] = await conn.query(sql, values);
      return result;
    },
    async update(table, data, where) {
      const { sql, values } = updateParts(table, data, where);
      const [result] = await conn.query(sql, values);
      return result;
    },
    async remove(table, where) {
      const { sql, values } = deleteParts(table, where);
      const [result] = await conn.query(sql, values);
      return result;
    },
  };
}

async function openSqlite(cfg: SqliteConfig): Promise<DbSession> {
  const db = new Database(cfg.file, { fileMustExist: true });
  db.pragma('busy_timeout = 3000');
  const all = <T>(sql: string, params: unknown[] = []) => db.prepare(sql).all(...params) as T[];
  const writeResult = (info: Database.RunResult) => ({ affectedRows: info.changes, insertId: Number(info.lastInsertRowid) });
  return {
    async close() {
      db.close();
    },
    async testInfo() {
      const row = db.prepare('SELECT sqlite_version() AS version').get() as { version?: string } | undefined;
      return { version: row?.version ? String(row.version) : '', database: cfg.file };
    },
    async databases() {
      return [];
    },
    async tables() {
      return all<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      ).map((r) => r.name);
    },
    async tableData(table, limit, offset) {
      const count = db.prepare(`SELECT COUNT(*) AS total FROM ${quote(table)}`).get() as { total?: number } | undefined;
      const rows = all<Record<string, unknown>>(`SELECT * FROM ${quote(table)} LIMIT ? OFFSET ?`, [limit, offset]);
      const info = all<{ name: string; type: string; notnull: number; dflt_value: unknown; pk: number }>(
        `PRAGMA table_info(${quote(table)})`,
      );
      const columns: ColumnInfo[] = info.map((c) => ({
        Field: c.name,
        Type: c.type || '',
        Null: c.notnull || c.pk ? 'NO' : 'YES',
        Key: c.pk ? 'PRI' : '',
        Default: c.dflt_value == null ? null : String(c.dflt_value),
        Extra: '',
      }));
      return { rows, columns, total: Number(count?.total) || 0 };
    },
    async query(sql) {
      const stmt = db.prepare(sql);
      if (stmt.reader) return { rows: stmt.all() as unknown[], fields: stmt.columns().map((c) => c.name) };
      return { result: writeResult(stmt.run()) };
    },
    async insert(table, data) {
      const { sql, values } = insertParts(table, data);
      return writeResult(db.prepare(sql).run(...values));
    },
    async update(table, data, where) {
      const { sql, values } = updateParts(table, data, where);
      return writeResult(db.prepare(sql).run(...values));
    },
    async remove(table, where) {
      const { sql, values } = deleteParts(table, where);
      return writeResult(db.prepare(sql).run(...values));
    },
  };
}

export async function POST(req: NextRequest) {
  const rl = rateLimit(req, 'db', 60);
  if (!rl.ok) return tooMany(rl.retryAfterSec);

  const parsed = await bodyJson<{
    mode?: string;
    config?: unknown;
    sql?: string;
    table?: string;
    limit?: number;
    offset?: number;
    data?: Record<string, unknown>;
    where?: Record<string, unknown>;
  }>(req);
  if (!parsed.ok) return Response.json({ error: parsed.message }, { status: 400 });

  const { mode = 'test', config: rawConfig, sql, limit = 50, offset = 0, data, where } = parsed.data;
  const cfg = parseConfig(rawConfig);
  if (!cfg) {
    return Response.json(
      { error: 'Konfigurasi database tidak valid. Isi host dan user (MySQL) atau path berkas (SQLite).' },
      { status: 400 },
    );
  }
  const tableName = typeof parsed.data.table === 'string' ? parsed.data.table.replace(/`/g, '') : '';
  const hasData = Boolean(data && Object.keys(data).length);
  const hasWhere = Boolean(where && Object.keys(where).length);

  let session: DbSession | null = null;
  try {
    session = cfg.engine === 'sqlite' ? await openSqlite(cfg) : await openMysql(cfg);

    switch (mode) {
      case 'test':
        return Response.json({ ok: true, ...(await session.testInfo()) });
      case 'databases':
        return Response.json({ ok: true, databases: await session.databases() });
      case 'tables': {
        if (cfg.engine === 'mysql' && !cfg.database) return Response.json({ error: 'Pilih database terlebih dahulu.' }, { status: 400 });
        return Response.json({ ok: true, tables: await session.tables() });
      }
      case 'table-data': {
        if (!tableName) return Response.json({ error: 'Nama tabel wajib diisi.' }, { status: 400 });
        const safeLimit = Math.max(1, Math.min(200, Math.trunc(Number(limit)) || 50));
        const safeOffset = Math.max(0, Math.trunc(Number(offset)) || 0);
        return Response.json({ ok: true, ...(await session.tableData(tableName, safeLimit, safeOffset)) });
      }
      case 'query': {
        const text = typeof sql === 'string' ? sql.trim() : '';
        if (!text) return Response.json({ error: 'SQL wajib diisi.' }, { status: 400 });
        return Response.json({ ok: true, ...(await session.query(text)) });
      }
      case 'insert': {
        if (!tableName || !hasData) return Response.json({ error: 'Tabel dan data wajib diisi.' }, { status: 400 });
        return Response.json({ ok: true, result: await session.insert(tableName, data ?? {}) });
      }
      case 'update': {
        if (!tableName || !hasData || !hasWhere) {
          return Response.json({ error: 'Tabel, data, dan where wajib diisi.' }, { status: 400 });
        }
        return Response.json({ ok: true, result: await session.update(tableName, data ?? {}, where ?? {}) });
      }
      case 'delete': {
        if (!tableName || !hasWhere) return Response.json({ error: 'Tabel dan where wajib diisi.' }, { status: 400 });
        return Response.json({ ok: true, result: await session.remove(tableName, where ?? {}) });
      }
      default:
        return Response.json({ error: `Mode tidak dikenal: ${mode}` }, { status: 400 });
    }
  } catch (e) {
    const err = e as Error;
    return Response.json({ error: `Database error: ${err.message}` }, { status: 500 });
  } finally {
    if (session) await session.close();
  }
}
