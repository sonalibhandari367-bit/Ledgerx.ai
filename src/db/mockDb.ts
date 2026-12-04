import { getTableColumns, getTableName, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { PgColumn, PgDialect, type PgTable } from 'drizzle-orm/pg-core';
import type * as schema from './schema.ts';

type Row = Record<string, unknown>;

const dialect = new PgDialect();

function getColumnMap(table: PgTable) {
  const cols = getTableColumns(table);
  const sqlToProp = new Map<string, string>();
  for (const [prop, col] of Object.entries(cols)) {
    sqlToProp.set(col.name, prop);
  }
  return { cols, sqlToProp };
}

function normalizeValue(val: unknown): unknown {
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(val)) {
    const t = Date.parse(val);
    if (!Number.isNaN(t)) return t;
  }
  return val;
}

function evaluateSqlFilter(
  row: Row,
  expr: SQL | undefined,
  sqlToProp: Map<string, string>
): boolean {
  if (!expr) return true;
  const { sql, params } = dialect.sqlToQuery(expr);

  // Recursively strip balanced outer parens and evaluate AND clauses
  const evalClause = (clause: string): boolean => {
    let trimmed = clause.trim();
    while (trimmed.startsWith('(') && trimmed.endsWith(')')) {
      let depth = 0;
      let wrapsAll = true;
      for (let i = 0; i < trimmed.length; i++) {
        if (trimmed[i] === '(') depth++;
        else if (trimmed[i] === ')') depth--;
        if (depth === 0 && i < trimmed.length - 1) {
          wrapsAll = false;
          break;
        }
      }
      if (wrapsAll) trimmed = trimmed.slice(1, -1).trim();
      else break;
    }

    // Split top-level ` and `
    const parts: string[] = [];
    let depth = 0;
    let last = 0;
    const lower = trimmed.toLowerCase();
    for (let i = 0; i < trimmed.length; i++) {
      if (trimmed[i] === '(') depth++;
      else if (trimmed[i] === ')') depth--;
      else if (depth === 0 && lower.startsWith(' and ', i)) {
        parts.push(trimmed.slice(last, i));
        last = i + 5;
        i += 4;
      }
    }
    if (parts.length > 0) {
      parts.push(trimmed.slice(last));
      return parts.every((p) => evalClause(p));
    }

    // Match `"table"."col" OP $N` or `"col" OP $N`
    const match = trimmed.match(
      /^(?:"[^"]+"\.)?"([^"]+)"\s*(=|!=|<>|>=|<=|>|<)\s*\$(\d+)$/
    );
    if (!match) return true;

    const [, colName, op, paramIdxStr] = match;
    const prop = sqlToProp.get(colName) ?? colName;
    const left = normalizeValue(row[prop]);
    const right = normalizeValue(params[Number(paramIdxStr) - 1]);

    switch (op) {
      case '=':
        return left === right;
      case '!=':
      case '<>':
        return left !== right;
      case '>=':
        return Number(left) >= Number(right);
      case '<=':
        return Number(left) <= Number(right);
      case '>':
        return Number(left) > Number(right);
      case '<':
        return Number(left) < Number(right);
      default:
        return true;
    }
  };

  return evalClause(sql);
}

function compareRows(
  a: Row,
  b: Row,
  orderExprs: Array<SQL | PgColumn>,
  sqlToProp: Map<string, string>
): number {
  for (const expr of orderExprs) {
    let colName = '';
    let dir: 'asc' | 'desc' = 'asc';

    if (expr instanceof PgColumn) {
      colName = expr.name;
    } else {
      const { sql } = dialect.sqlToQuery(expr);
      const m = sql.trim().match(/^(?:"[^"]+"\.)?"([^"]+)"(?:\s+(asc|desc))?$/i);
      if (m) {
        colName = m[1];
        dir = (m[2]?.toLowerCase() as 'asc' | 'desc') || 'asc';
      }
    }

    if (!colName) continue;
    const prop = sqlToProp.get(colName) ?? colName;
    const va = normalizeValue(a[prop]);
    const vb = normalizeValue(b[prop]);

    let cmp = 0;
    if (va === vb) cmp = 0;
    else if (va === null || va === undefined) cmp = -1;
    else if (vb === null || vb === undefined) cmp = 1;
    else if (typeof va === 'number' && typeof vb === 'number') cmp = va - vb;
    else cmp = String(va).localeCompare(String(vb));

    if (cmp !== 0) return dir === 'desc' ? -cmp : cmp;
  }
  return 0;
}

function applyDefaults(tableName: string, values: Row, nextId: number): Row {
  const now = new Date();
  const base: Row = { id: nextId, createdAt: now, ...values };
  if (tableName === 'users') {
    base.displayName = values.displayName ?? 'Account Holder';
    base.role = values.role ?? 'customer';
  } else if (tableName === 'accounts') {
    base.accountType = values.accountType ?? 'checking';
    base.status = values.status ?? 'active';
    base.balanceCents = values.balanceCents ?? 0;
    base.dailyLimitCents = values.dailyLimitCents ?? 1000000;
    base.currency = values.currency ?? 'INR';
    base.updatedAt = values.updatedAt ?? now;
  } else if (tableName === 'transactions') {
    base.idempotencyKey = values.idempotencyKey ?? null;
    base.counterpartyAccountId = values.counterpartyAccountId ?? null;
    base.counterpartyAccountNumber = values.counterpartyAccountNumber ?? null;
    base.category = values.category ?? 'General';
    base.status = values.status ?? 'posted';
  } else if (tableName === 'exception_logs') {
    base.accountNumber = values.accountNumber ?? null;
    base.attemptedAmountCents = values.attemptedAmountCents ?? null;
    base.isSimulation = values.isSimulation ?? false;
  }
  return base;
}

export function createMockDrizzleDb(): NodePgDatabase<typeof schema> {
  let tables = new Map<string, Row[]>();
  let counters = new Map<string, number>();

  const getRows = (name: string): Row[] => {
    let list = tables.get(name);
    if (!list) {
      list = [];
      tables.set(name, list);
    }
    return list;
  };

  const nextIdFor = (name: string): number => {
    const next = (counters.get(name) ?? 0) + 1;
    counters.set(name, next);
    return next;
  };

  interface MockDbApi {
    select: () => {
      from: (table: PgTable) => unknown;
    };
    insert: (table: PgTable) => unknown;
    update: (table: PgTable) => unknown;
    transaction: <T>(fn: (tx: MockDbApi) => Promise<T>) => Promise<T>;
  }

  const makeApi = (): MockDbApi => ({
    select() {
      return {
        from(table: PgTable) {
          const tableName = getTableName(table);
          const { sqlToProp } = getColumnMap(table);
          let whereExpr: SQL | undefined;
          let orderExprs: Array<SQL | PgColumn> = [];
          let limitCount: number | undefined;

          const exec = async () => {
            let result = getRows(tableName)
              .filter((r) => evaluateSqlFilter(r, whereExpr, sqlToProp))
              .map((r) => ({ ...r }));
            if (orderExprs.length > 0) {
              result.sort((a, b) => compareRows(a, b, orderExprs, sqlToProp));
            }
            if (typeof limitCount === 'number') {
              result = result.slice(0, limitCount);
            }
            return result;
          };

          const builder = {
            where(expr: SQL | undefined) {
              whereExpr = expr;
              return builder;
            },
            orderBy(...exprs: Array<SQL | PgColumn>) {
              orderExprs = exprs;
              return builder;
            },
            limit(n: number) {
              limitCount = n;
              return builder;
            },
            then<TResult1 = Row[], TResult2 = never>(
              onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
              onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
            ) {
              return exec().then(onfulfilled, onrejected);
            },
          };

          return builder;
        },
      };
    },

    insert(table: PgTable) {
      const tableName = getTableName(table);
      const { sqlToProp } = getColumnMap(table);
      return {
        values(rawValues: Row | Row[]) {
          const items = Array.isArray(rawValues) ? rawValues : [rawValues];
          let conflictTargetProp: string | null = null;
          let conflictSet: Row | null = null;

          const exec = async () => {
            const list = getRows(tableName);
            const affected: Row[] = [];

            for (const item of items) {
              if (conflictTargetProp && conflictSet) {
                const existing = list.find(
                  (r) => r[conflictTargetProp!] === item[conflictTargetProp!]
                );
                if (existing) {
                  Object.assign(existing, conflictSet);
                  affected.push({ ...existing });
                  continue;
                }
              }

              const row = applyDefaults(tableName, item, nextIdFor(tableName));
              list.push(row);
              affected.push({ ...row });
            }
            return affected;
          };

          const builder = {
            onConflictDoUpdate(opts: { target: PgColumn; set: Row }) {
              conflictTargetProp = sqlToProp.get(opts.target.name) ?? opts.target.name;
              conflictSet = opts.set;
              return builder;
            },
            returning() {
              return exec();
            },
            then<TResult1 = Row[], TResult2 = never>(
              onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
              onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
            ) {
              return exec().then(onfulfilled, onrejected);
            },
          };

          return builder;
        },
      };
    },

    update(table: PgTable) {
      const tableName = getTableName(table);
      const { sqlToProp } = getColumnMap(table);
      return {
        set(patch: Row) {
          let whereExpr: SQL | undefined;

          const exec = async () => {
            const list = getRows(tableName);
            const updated: Row[] = [];
            for (const row of list) {
              if (evaluateSqlFilter(row, whereExpr, sqlToProp)) {
                Object.assign(row, patch);
                updated.push({ ...row });
              }
            }
            return updated;
          };

          const builder = {
            where(expr: SQL | undefined) {
              whereExpr = expr;
              return builder;
            },
            returning() {
              return exec();
            },
            then<TResult1 = Row[], TResult2 = never>(
              onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
              onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
            ) {
              return exec().then(onfulfilled, onrejected);
            },
          };

          return builder;
        },
      };
    },

    async transaction<T>(fn: (tx: MockDbApi) => Promise<T>): Promise<T> {
      const snapshotTables = new Map<string, Row[]>();
      for (const [k, v] of tables.entries()) {
        snapshotTables.set(
          k,
          v.map((r) => ({ ...r }))
        );
      }
      const snapshotCounters = new Map(counters);

      try {
        return await fn(makeApi());
      } catch (err) {
        tables = snapshotTables;
        counters = snapshotCounters;
        throw err;
      }
    },
  });

  return makeApi() as unknown as NodePgDatabase<typeof schema>;
}
