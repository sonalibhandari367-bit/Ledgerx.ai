var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/server/app.ts
import crypto3 from "node:crypto";
import { existsSync as existsSync2 } from "node:fs";
import fs from "node:fs/promises";
import path2 from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { eq as eq3 } from "drizzle-orm";
import express from "express";

// src/db/index.ts
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";

// src/db/mockDb.ts
import { getTableColumns, getTableName } from "drizzle-orm";
import { PgColumn, PgDialect } from "drizzle-orm/pg-core";
var dialect = new PgDialect();
function getColumnMap(table) {
  const cols = getTableColumns(table);
  const sqlToProp = /* @__PURE__ */ new Map();
  for (const [prop, col] of Object.entries(cols)) {
    sqlToProp.set(col.name, prop);
  }
  return { cols, sqlToProp };
}
function normalizeValue(val) {
  if (val instanceof Date) return val.getTime();
  if (typeof val === "string" && /^\d{4}-\d{2}-\d{2}T/.test(val)) {
    const t = Date.parse(val);
    if (!Number.isNaN(t)) return t;
  }
  return val;
}
function evaluateSqlFilter(row, expr, sqlToProp) {
  if (!expr) return true;
  const { sql, params } = dialect.sqlToQuery(expr);
  const evalClause = (clause) => {
    let trimmed = clause.trim();
    while (trimmed.startsWith("(") && trimmed.endsWith(")")) {
      let depth2 = 0;
      let wrapsAll = true;
      for (let i = 0; i < trimmed.length; i++) {
        if (trimmed[i] === "(") depth2++;
        else if (trimmed[i] === ")") depth2--;
        if (depth2 === 0 && i < trimmed.length - 1) {
          wrapsAll = false;
          break;
        }
      }
      if (wrapsAll) trimmed = trimmed.slice(1, -1).trim();
      else break;
    }
    const parts = [];
    let depth = 0;
    let last = 0;
    const lower = trimmed.toLowerCase();
    for (let i = 0; i < trimmed.length; i++) {
      if (trimmed[i] === "(") depth++;
      else if (trimmed[i] === ")") depth--;
      else if (depth === 0 && lower.startsWith(" and ", i)) {
        parts.push(trimmed.slice(last, i));
        last = i + 5;
        i += 4;
      }
    }
    if (parts.length > 0) {
      parts.push(trimmed.slice(last));
      return parts.every((p) => evalClause(p));
    }
    const match = trimmed.match(
      /^(?:"[^"]+"\.)?"([^"]+)"\s*(=|!=|<>|>=|<=|>|<)\s*\$(\d+)$/
    );
    if (!match) return true;
    const [, colName, op, paramIdxStr] = match;
    const prop = sqlToProp.get(colName) ?? colName;
    const left = normalizeValue(row[prop]);
    const right = normalizeValue(params[Number(paramIdxStr) - 1]);
    switch (op) {
      case "=":
        return left === right;
      case "!=":
      case "<>":
        return left !== right;
      case ">=":
        return Number(left) >= Number(right);
      case "<=":
        return Number(left) <= Number(right);
      case ">":
        return Number(left) > Number(right);
      case "<":
        return Number(left) < Number(right);
      default:
        return true;
    }
  };
  return evalClause(sql);
}
function compareRows(a, b, orderExprs, sqlToProp) {
  for (const expr of orderExprs) {
    let colName = "";
    let dir = "asc";
    if (expr instanceof PgColumn) {
      colName = expr.name;
    } else {
      const { sql } = dialect.sqlToQuery(expr);
      const m = sql.trim().match(/^(?:"[^"]+"\.)?"([^"]+)"(?:\s+(asc|desc))?$/i);
      if (m) {
        colName = m[1];
        dir = m[2]?.toLowerCase() || "asc";
      }
    }
    if (!colName) continue;
    const prop = sqlToProp.get(colName) ?? colName;
    const va = normalizeValue(a[prop]);
    const vb = normalizeValue(b[prop]);
    let cmp = 0;
    if (va === vb) cmp = 0;
    else if (va === null || va === void 0) cmp = -1;
    else if (vb === null || vb === void 0) cmp = 1;
    else if (typeof va === "number" && typeof vb === "number") cmp = va - vb;
    else cmp = String(va).localeCompare(String(vb));
    if (cmp !== 0) return dir === "desc" ? -cmp : cmp;
  }
  return 0;
}
function applyDefaults(tableName, values, nextId) {
  const now = /* @__PURE__ */ new Date();
  const base = { id: nextId, createdAt: now, ...values };
  if (tableName === "users") {
    base.displayName = values.displayName ?? "Account Holder";
    base.role = values.role ?? "customer";
  } else if (tableName === "accounts") {
    base.accountType = values.accountType ?? "checking";
    base.status = values.status ?? "active";
    base.balanceCents = values.balanceCents ?? 0;
    base.dailyLimitCents = values.dailyLimitCents ?? 1e6;
    base.currency = values.currency ?? "INR";
    base.updatedAt = values.updatedAt ?? now;
  } else if (tableName === "transactions") {
    base.idempotencyKey = values.idempotencyKey ?? null;
    base.counterpartyAccountId = values.counterpartyAccountId ?? null;
    base.counterpartyAccountNumber = values.counterpartyAccountNumber ?? null;
    base.category = values.category ?? "General";
    base.status = values.status ?? "posted";
  } else if (tableName === "exception_logs") {
    base.accountNumber = values.accountNumber ?? null;
    base.attemptedAmountCents = values.attemptedAmountCents ?? null;
    base.isSimulation = values.isSimulation ?? false;
  }
  return base;
}
function createMockDrizzleDb() {
  let tables = /* @__PURE__ */ new Map();
  let counters = /* @__PURE__ */ new Map();
  const getRows = (name) => {
    let list = tables.get(name);
    if (!list) {
      list = [];
      tables.set(name, list);
    }
    return list;
  };
  const nextIdFor = (name) => {
    const next = (counters.get(name) ?? 0) + 1;
    counters.set(name, next);
    return next;
  };
  const makeApi = () => ({
    select() {
      return {
        from(table) {
          const tableName = getTableName(table);
          const { sqlToProp } = getColumnMap(table);
          let whereExpr;
          let orderExprs = [];
          let limitCount;
          const exec = async () => {
            let result = getRows(tableName).filter((r) => evaluateSqlFilter(r, whereExpr, sqlToProp)).map((r) => ({ ...r }));
            if (orderExprs.length > 0) {
              result.sort((a, b) => compareRows(a, b, orderExprs, sqlToProp));
            }
            if (typeof limitCount === "number") {
              result = result.slice(0, limitCount);
            }
            return result;
          };
          const builder = {
            where(expr) {
              whereExpr = expr;
              return builder;
            },
            orderBy(...exprs) {
              orderExprs = exprs;
              return builder;
            },
            limit(n) {
              limitCount = n;
              return builder;
            },
            then(onfulfilled, onrejected) {
              return exec().then(onfulfilled, onrejected);
            }
          };
          return builder;
        }
      };
    },
    insert(table) {
      const tableName = getTableName(table);
      const { sqlToProp } = getColumnMap(table);
      return {
        values(rawValues) {
          const items = Array.isArray(rawValues) ? rawValues : [rawValues];
          let conflictTargetProp = null;
          let conflictSet = null;
          const exec = async () => {
            const list = getRows(tableName);
            const affected = [];
            for (const item of items) {
              if (conflictTargetProp && conflictSet) {
                const existing = list.find(
                  (r) => r[conflictTargetProp] === item[conflictTargetProp]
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
            onConflictDoUpdate(opts) {
              conflictTargetProp = sqlToProp.get(opts.target.name) ?? opts.target.name;
              conflictSet = opts.set;
              return builder;
            },
            returning() {
              return exec();
            },
            then(onfulfilled, onrejected) {
              return exec().then(onfulfilled, onrejected);
            }
          };
          return builder;
        }
      };
    },
    update(table) {
      const tableName = getTableName(table);
      const { sqlToProp } = getColumnMap(table);
      return {
        set(patch) {
          let whereExpr;
          const exec = async () => {
            const list = getRows(tableName);
            const updated = [];
            for (const row of list) {
              if (evaluateSqlFilter(row, whereExpr, sqlToProp)) {
                Object.assign(row, patch);
                updated.push({ ...row });
              }
            }
            return updated;
          };
          const builder = {
            where(expr) {
              whereExpr = expr;
              return builder;
            },
            returning() {
              return exec();
            },
            then(onfulfilled, onrejected) {
              return exec().then(onfulfilled, onrejected);
            }
          };
          return builder;
        }
      };
    },
    async transaction(fn) {
      const snapshotTables = /* @__PURE__ */ new Map();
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
    }
  });
  return makeApi();
}

// src/db/schema.ts
var schema_exports = {};
__export(schema_exports, {
  accounts: () => accounts,
  accountsRelations: () => accountsRelations,
  exceptionLogs: () => exceptionLogs,
  exceptionLogsRelations: () => exceptionLogsRelations,
  transactions: () => transactions,
  transactionsRelations: () => transactionsRelations,
  users: () => users,
  usersRelations: () => usersRelations
});
import { relations } from "drizzle-orm";
import {
  bigint,
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp
} from "drizzle-orm/pg-core";
var users = pgTable("users", {
  id: serial("id").primaryKey(),
  uid: text("uid").notNull().unique(),
  email: text("email").notNull(),
  displayName: text("display_name").notNull().default("Account Holder"),
  role: text("role").notNull().default("customer"),
  // 'admin' | 'auditor' | 'customer'
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var accounts = pgTable("accounts", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id).notNull(),
  accountNumber: text("account_number").notNull().unique(),
  title: text("title").notNull(),
  accountType: text("account_type").notNull().default("checking"),
  // 'checking' | 'savings' | 'treasury'
  status: text("status").notNull().default("active"),
  // 'active' | 'frozen' | 'closed'
  balanceCents: bigint("balance_cents", { mode: "number" }).notNull().default(0),
  dailyLimitCents: bigint("daily_limit_cents", { mode: "number" }).notNull().default(1e6),
  currency: text("currency").notNull().default("INR"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var transactions = pgTable("transactions", {
  id: serial("id").primaryKey(),
  referenceId: text("reference_id").notNull().unique(),
  idempotencyKey: text("idempotency_key").unique(),
  userId: integer("user_id").references(() => users.id).notNull(),
  accountId: integer("account_id").references(() => accounts.id).notNull(),
  counterpartyAccountId: integer("counterparty_account_id").references(
    () => accounts.id
  ),
  counterpartyAccountNumber: text("counterparty_account_number"),
  txType: text("tx_type").notNull(),
  // 'deposit' | 'withdrawal' | 'transfer_out' | 'transfer_in'
  amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
  balanceAfterCents: bigint("balance_after_cents", { mode: "number" }).notNull(),
  category: text("category").notNull().default("General"),
  description: text("description").notNull(),
  status: text("status").notNull().default("posted"),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var exceptionLogs = pgTable("exception_logs", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id).notNull(),
  exceptionClass: text("exception_class").notNull(),
  errorCode: text("error_code").notNull(),
  httpStatus: integer("http_status").notNull(),
  operation: text("operation").notNull(),
  accountNumber: text("account_number"),
  attemptedAmountCents: bigint("attempted_amount_cents", { mode: "number" }),
  message: text("message").notNull(),
  detailsJson: text("details_json").notNull(),
  isSimulation: boolean("is_simulation").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var usersRelations = relations(users, ({ many }) => ({
  accounts: many(accounts),
  transactions: many(transactions),
  exceptionLogs: many(exceptionLogs)
}));
var accountsRelations = relations(accounts, ({ one, many }) => ({
  owner: one(users, {
    fields: [accounts.userId],
    references: [users.id]
  }),
  transactions: many(transactions)
}));
var transactionsRelations = relations(transactions, ({ one }) => ({
  owner: one(users, {
    fields: [transactions.userId],
    references: [users.id]
  }),
  account: one(accounts, {
    fields: [transactions.accountId],
    references: [accounts.id]
  })
}));
var exceptionLogsRelations = relations(exceptionLogs, ({ one }) => ({
  owner: one(users, {
    fields: [exceptionLogs.userId],
    references: [users.id]
  })
}));

// src/db/index.ts
var { Pool } = pg;
var databaseUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
var hasCloudSqlConfig = Boolean(process.env.SQL_HOST && process.env.SQL_DB_NAME);
var createPool = () => {
  if (!databaseUrl && !hasCloudSqlConfig) {
    return null;
  }
  if (!global._postgresPool) {
    if (databaseUrl) {
      const isLocal = databaseUrl.includes("localhost") || databaseUrl.includes("127.0.0.1");
      global._postgresPool = new Pool({
        connectionString: databaseUrl,
        ssl: isLocal ? false : { rejectUnauthorized: false },
        max: 10,
        connectionTimeoutMillis: 15e3
      });
    } else {
      global._postgresPool = new Pool({
        host: process.env.SQL_HOST,
        user: process.env.SQL_USER,
        password: process.env.SQL_PASSWORD,
        database: process.env.SQL_DB_NAME,
        max: 10,
        connectionTimeoutMillis: 15e3
      });
    }
    global._postgresPool.on("error", (err) => {
      console.error("Unexpected error on idle SQL pool client:", err);
    });
  }
  return global._postgresPool;
};
var pool = createPool();
var db;
if (pool) {
  db = drizzle(pool, { schema: schema_exports });
} else {
  console.warn(
    "[LedgerX] No PostgreSQL connection configured \u2014 using in-memory Drizzle fallback"
  );
  db = createMockDrizzleDb();
}

// src/db/users.ts
import { eq } from "drizzle-orm";
async function getOrCreateUser(uid, email, displayName) {
  try {
    const resolvedName = displayName && displayName.trim().length > 0 ? displayName.trim() : email.split("@")[0] || "Account Holder";
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length > 0) {
      const updated = await db.update(users).set({
        email,
        displayName: existing[0].displayName || resolvedName
      }).where(eq(users.uid, uid)).returning();
      return updated[0];
    }
    const result = await db.insert(users).values({
      uid,
      email,
      displayName: resolvedName,
      role: "customer"
    }).onConflictDoUpdate({
      target: users.uid,
      set: { email }
    }).returning();
    return result[0];
  } catch (error) {
    console.error("Failed to upsert user:", error);
    throw new Error("Unable to synchronize user profile.", { cause: error });
  }
}

// src/middleware/auth.ts
import crypto from "node:crypto";

// src/lib/firebase-admin.ts
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
function resolveProjectId() {
  if (process.env.FIREBASE_PROJECT_ID) {
    return process.env.FIREBASE_PROJECT_ID;
  }
  try {
    const cfgPath = path.resolve(process.cwd(), "firebase-applet-config.json");
    if (existsSync(cfgPath)) {
      const parsed = JSON.parse(readFileSync(cfgPath, "utf-8"));
      if (parsed?.projectId) return parsed.projectId;
    }
  } catch {
  }
  return "juicy-zucchini-4drm3";
}
var cachedAuth = null;
function getAdminAuth() {
  if (!cachedAuth) {
    if (!getApps().length) {
      initializeApp({ projectId: resolveProjectId() });
    }
    cachedAuth = getAuth();
  }
  return cachedAuth;
}

// src/middleware/auth.ts
var RUNTIME_SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
var SESSION_PREFIX = "lx1.";
var SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1e3;
function createSessionToken(payload) {
  const body = {
    uid: payload.uid,
    email: payload.email,
    name: payload.displayName,
    exp: Date.now() + SESSION_TTL_MS
  };
  const encoded = Buffer.from(JSON.stringify(body), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", RUNTIME_SESSION_SECRET).update(encoded).digest("base64url");
  return `${SESSION_PREFIX}${encoded}.${sig}`;
}
function verifySessionToken(token) {
  if (!token.startsWith(SESSION_PREFIX)) return null;
  const rest = token.slice(SESSION_PREFIX.length);
  const dotIdx = rest.indexOf(".");
  if (dotIdx <= 0) return null;
  const encoded = rest.slice(0, dotIdx);
  const providedSig = rest.slice(dotIdx + 1);
  if (!encoded || !providedSig) return null;
  const expectedSig = crypto.createHmac("sha256", RUNTIME_SESSION_SECRET).update(encoded).digest("base64url");
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    );
    if (!parsed?.uid || !parsed?.email || typeof parsed.exp !== "number") {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
var requireAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "Unauthorized: Missing bearer token",
      errorCode: "ERR_MISSING_AUTH_TOKEN",
      exceptionClass: "AuthenticationRequiredError"
    });
  }
  const token = authHeader.split("Bearer ")[1];
  const localSession = verifySessionToken(token);
  if (localSession) {
    try {
      const dbUser = await getOrCreateUser(
        localSession.uid,
        localSession.email,
        localSession.name
      );
      req.dbUser = dbUser;
      return next();
    } catch (error) {
      console.error("Error hydrating local session user:", error);
      return res.status(500).json({
        error: "Unable to load user profile.",
        errorCode: "ERR_LEDGER_INTERNAL"
      });
    }
  }
  try {
    const decodedToken = await getAdminAuth().verifyIdToken(token);
    req.user = decodedToken;
    const dbUser = await getOrCreateUser(
      decodedToken.uid,
      decodedToken.email || `${decodedToken.uid}@ledgerx.local`,
      typeof decodedToken.name === "string" ? decodedToken.name : void 0
    );
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error("Error verifying authentication token:", error);
    return res.status(401).json({
      error: "Unauthorized: Invalid or expired authentication token",
      errorCode: "ERR_INVALID_AUTH_TOKEN",
      exceptionClass: "InvalidAuthTokenError"
    });
  }
};

// src/server/exceptions.ts
var INR_FORMATTER = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});
function formatInrFromPaise(paise) {
  return INR_FORMATTER.format(paise / 100);
}
var LedgerBaseException = class extends Error {
  constructor(params) {
    super(params.message);
    this.name = params.exceptionClass;
    this.exceptionClass = params.exceptionClass;
    this.errorCode = params.errorCode;
    this.httpStatus = params.httpStatus;
    this.category = params.category;
    this.remediation = params.remediation;
    this.recoverable = params.recoverable;
    this.pythonEquivalent = params.pythonEquivalent;
    this.context = params.context ?? {};
    this.timestamp = (/* @__PURE__ */ new Date()).toISOString();
    Object.setPrototypeOf(this, new.target.prototype);
  }
  getHierarchyPath() {
    return ["Exception", "LedgerBaseException", this.exceptionClass];
  }
  toJSON() {
    return {
      exceptionClass: this.exceptionClass,
      errorCode: this.errorCode,
      httpStatus: this.httpStatus,
      category: this.category,
      hierarchyPath: this.getHierarchyPath(),
      pythonEquivalent: this.pythonEquivalent,
      message: this.message,
      remediation: this.remediation,
      recoverable: this.recoverable,
      context: this.context,
      timestamp: this.timestamp
    };
  }
};
var InvalidAmountError = class extends LedgerBaseException {
  constructor(attemptedAmountCents, reason) {
    super({
      exceptionClass: "InvalidAmountError",
      errorCode: "ERR_INVALID_AMOUNT",
      httpStatus: 400,
      category: "validation",
      message: reason || `Transaction amount (${formatInrFromPaise(attemptedAmountCents)}) must be strictly positive and finite.`,
      remediation: "Provide a positive monetary amount greater than \u20B90.00 with at most two decimal places.",
      recoverable: true,
      pythonEquivalent: "class InvalidAmountError(LedgerBaseException)",
      context: {
        attemptedAmountCents,
        minimumAllowedCents: 1
      }
    });
  }
};
var InsufficientFundsError = class extends LedgerBaseException {
  constructor(accountNumber, availableBalanceCents, requestedAmountCents) {
    const shortfallCents = Math.max(0, requestedAmountCents - availableBalanceCents);
    super({
      exceptionClass: "InsufficientFundsError",
      errorCode: "ERR_INSUFFICIENT_FUNDS",
      httpStatus: 422,
      category: "balance",
      message: `Insufficient funds in ${accountNumber}: available ${formatInrFromPaise(availableBalanceCents)}, requested ${formatInrFromPaise(requestedAmountCents)}.`,
      remediation: "Reduce the withdrawal/transfer amount or deposit additional funds before retrying.",
      recoverable: true,
      pythonEquivalent: "class InsufficientFundsError(LedgerBaseException)",
      context: {
        accountNumber,
        availableBalanceCents,
        requestedAmountCents,
        shortfallCents
      }
    });
  }
};
var AccountFrozenError = class extends LedgerBaseException {
  constructor(accountNumber, operation) {
    super({
      exceptionClass: "AccountFrozenError",
      errorCode: "ERR_ACCOUNT_FROZEN",
      httpStatus: 423,
      category: "account_state",
      message: `Account ${accountNumber} is currently frozen and cannot process ${operation} operations.`,
      remediation: "Unfreeze the account from Account Controls after verifying compliance status.",
      recoverable: true,
      pythonEquivalent: "class AccountFrozenError(LedgerBaseException)",
      context: {
        accountNumber,
        blockedOperation: operation,
        accountStatus: "frozen"
      }
    });
  }
};
var AccountClosedError = class extends LedgerBaseException {
  constructor(accountNumber, reason) {
    super({
      exceptionClass: "AccountClosedError",
      errorCode: "ERR_ACCOUNT_CLOSED",
      httpStatus: 410,
      category: "account_state",
      message: reason || `Account ${accountNumber} is permanently closed and immutable in the ledger.`,
      remediation: "Ensure balance is \u20B90.00 before closing, or open a new active account for future transactions.",
      recoverable: false,
      pythonEquivalent: "class AccountClosedError(LedgerBaseException)",
      context: {
        accountNumber,
        accountStatus: "closed"
      }
    });
  }
};
var DailyLimitExceededError = class extends LedgerBaseException {
  constructor(accountNumber, dailyLimitCents, usedTodayCents, attemptedAmountCents) {
    const remainingCents = Math.max(0, dailyLimitCents - usedTodayCents);
    super({
      exceptionClass: "DailyLimitExceededError",
      errorCode: "ERR_DAILY_LIMIT_EXCEEDED",
      httpStatus: 429,
      category: "balance",
      message: `Daily debit limit (${formatInrFromPaise(dailyLimitCents)}) exceeded on ${accountNumber}. Remaining allowance today: ${formatInrFromPaise(remainingCents)}.`,
      remediation: "Split the disbursement across business days or request a higher daily debit cap.",
      recoverable: true,
      pythonEquivalent: "class DailyLimitExceededError(LedgerBaseException)",
      context: {
        accountNumber,
        dailyLimitCents,
        usedTodayCents,
        attemptedAmountCents,
        remainingAllowanceCents: remainingCents
      }
    });
  }
};
var SameAccountTransferError = class extends LedgerBaseException {
  constructor(accountNumber) {
    super({
      exceptionClass: "SameAccountTransferError",
      errorCode: "ERR_SAME_ACCOUNT_TRANSFER",
      httpStatus: 400,
      category: "validation",
      message: `Cannot initiate an internal transfer where source and destination are both ${accountNumber}.`,
      remediation: "Select a distinct destination account number.",
      recoverable: true,
      pythonEquivalent: "class SameAccountTransferError(LedgerBaseException)",
      context: {
        sourceAccountNumber: accountNumber,
        destinationAccountNumber: accountNumber
      }
    });
  }
};
var DuplicateTransactionError = class extends LedgerBaseException {
  constructor(idempotencyKey, existingReferenceId) {
    super({
      exceptionClass: "DuplicateTransactionError",
      errorCode: "ERR_DUPLICATE_TRANSACTION",
      httpStatus: 409,
      category: "idempotency",
      message: `Duplicate transaction rejected for idempotency key "${idempotencyKey}" (already posted as ${existingReferenceId}).`,
      remediation: "Use the previously returned transaction reference or generate a fresh idempotency key for a new transfer.",
      recoverable: true,
      pythonEquivalent: "class DuplicateTransactionError(LedgerBaseException)",
      context: {
        idempotencyKey,
        existingReferenceId
      }
    });
  }
};
var AccountNotFoundError = class extends LedgerBaseException {
  constructor(identifier) {
    super({
      exceptionClass: "AccountNotFoundError",
      errorCode: "ERR_ACCOUNT_NOT_FOUND",
      httpStatus: 404,
      category: "account_state",
      message: `No ledger account found matching identifier "${identifier}".`,
      remediation: "Verify the target account number (LX-XXXX-XXXX) and try again.",
      recoverable: true,
      pythonEquivalent: "class AccountNotFoundError(LedgerBaseException)",
      context: {
        requestedIdentifier: identifier
      }
    });
  }
};
var UnauthorizedAccountAccessError = class extends LedgerBaseException {
  constructor(accountNumber, actorRole) {
    super({
      exceptionClass: "UnauthorizedAccountAccessError",
      errorCode: "ERR_UNAUTHORIZED_ACCOUNT_ACCESS",
      httpStatus: 403,
      category: "security",
      message: `Access denied to account ${accountNumber} for role "${actorRole}". Ownership or elevated compliance privileges required.`,
      remediation: "Verify account ownership or authenticate with an authorized institutional custodian account.",
      recoverable: false,
      pythonEquivalent: "class UnauthorizedAccountAccessError(LedgerBaseException)",
      context: {
        accountNumber,
        actorRole
      }
    });
  }
};
var CurrencyMismatchError = class extends LedgerBaseException {
  constructor(sourceCurrency, destinationCurrency) {
    super({
      exceptionClass: "CurrencyMismatchError",
      errorCode: "ERR_CURRENCY_MISMATCH",
      httpStatus: 422,
      category: "validation",
      message: `Cross-currency ledger settlement (${sourceCurrency} -> ${destinationCurrency}) requires FX conversion desk routing.`,
      remediation: "Transfer between accounts denominated in the same currency.",
      recoverable: true,
      pythonEquivalent: "class CurrencyMismatchError(LedgerBaseException)",
      context: {
        sourceCurrency,
        destinationCurrency
      }
    });
  }
};
var EXCEPTION_CATALOG = [
  {
    exceptionClass: "InsufficientFundsError",
    errorCode: "ERR_INSUFFICIENT_FUNDS",
    httpStatus: 422,
    category: "balance",
    description: "Raised when a debit or transfer exceeds the posted available balance."
  },
  {
    exceptionClass: "AccountFrozenError",
    errorCode: "ERR_ACCOUNT_FROZEN",
    httpStatus: 423,
    category: "account_state",
    description: "Raised when any mutation is attempted on an administratively frozen account."
  },
  {
    exceptionClass: "DailyLimitExceededError",
    errorCode: "ERR_DAILY_LIMIT_EXCEEDED",
    httpStatus: 429,
    category: "balance",
    description: "Raised when cumulative 24-hour debits breach the account daily cap."
  },
  {
    exceptionClass: "InvalidAmountError",
    errorCode: "ERR_INVALID_AMOUNT",
    httpStatus: 400,
    category: "validation",
    description: "Raised on zero, negative, NaN, or non-integer-paise monetary inputs."
  },
  {
    exceptionClass: "SameAccountTransferError",
    errorCode: "ERR_SAME_ACCOUNT_TRANSFER",
    httpStatus: 400,
    category: "validation",
    description: "Raised when source and destination account numbers are identical."
  },
  {
    exceptionClass: "DuplicateTransactionError",
    errorCode: "ERR_DUPLICATE_TRANSACTION",
    httpStatus: 409,
    category: "idempotency",
    description: "Raised when an idempotency key collides with an already posted transaction."
  },
  {
    exceptionClass: "AccountNotFoundError",
    errorCode: "ERR_ACCOUNT_NOT_FOUND",
    httpStatus: 404,
    category: "account_state",
    description: "Raised when a requested account ID or LX number does not exist."
  },
  {
    exceptionClass: "UnauthorizedAccountAccessError",
    errorCode: "ERR_UNAUTHORIZED_ACCOUNT_ACCESS",
    httpStatus: 403,
    category: "security",
    description: "Raised on RBAC or ownership violations across isolated user ledgers."
  },
  {
    exceptionClass: "AccountClosedError",
    errorCode: "ERR_ACCOUNT_CLOSED",
    httpStatus: 410,
    category: "account_state",
    description: "Raised when mutating a closed account or closing an account with positive funds."
  },
  {
    exceptionClass: "CurrencyMismatchError",
    errorCode: "ERR_CURRENCY_MISMATCH",
    httpStatus: 422,
    category: "validation",
    description: "Raised when attempting direct settlement across differing currencies."
  }
];

// src/server/ledgerEngine.ts
import crypto2 from "node:crypto";
import { and, desc, eq as eq2, gte } from "drizzle-orm";
function generateAccountNumber(prefix) {
  const seg1 = crypto2.randomInt(1e3, 9999);
  const seg2 = crypto2.randomInt(1e3, 9999);
  return `LX-${prefix}${String(seg1).slice(0, 2)}-${seg2}`;
}
function generateReferenceId() {
  const datePart = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replace(/-/g, "");
  const randPart = crypto2.randomBytes(3).toString("hex").toUpperCase();
  return `TX-${datePart}-${randPart}`;
}
function validateAmountCents(amountCents) {
  if (typeof amountCents !== "number" || !Number.isFinite(amountCents) || !Number.isInteger(amountCents) || amountCents <= 0) {
    const safeAttempt = typeof amountCents === "number" && Number.isFinite(amountCents) ? Math.round(amountCents) : 0;
    throw new InvalidAmountError(
      safeAttempt,
      "Transaction amount must be a positive integer number of paise greater than \u20B90.00."
    );
  }
  return amountCents;
}
var BankingLedgerService = class {
  async logException(userId, err, operation, accountNumber, attemptedAmountCents, isSimulation = false) {
    try {
      const [inserted] = await db.insert(exceptionLogs).values({
        userId,
        exceptionClass: err.exceptionClass,
        errorCode: err.errorCode,
        httpStatus: err.httpStatus,
        operation,
        accountNumber: accountNumber ?? null,
        attemptedAmountCents: attemptedAmountCents ?? null,
        message: err.message,
        detailsJson: JSON.stringify(err.toJSON()),
        isSimulation
      }).returning();
      return inserted;
    } catch (dbErr) {
      console.error("Failed to persist exception audit log:", dbErr);
      return null;
    }
  }
  async bootstrapStarterAccountsIfEmpty(userId, displayName) {
    try {
      const existing = await db.select().from(accounts).where(eq2(accounts.userId, userId)).limit(1);
      if (existing.length > 0) {
        return;
      }
      await db.transaction(async (tx) => {
        const recheck = await tx.select().from(accounts).where(eq2(accounts.userId, userId)).limit(1);
        if (recheck.length > 0) return;
        const now = Date.now();
        const dayMs = 864e5;
        const [checking] = await tx.insert(accounts).values({
          userId,
          accountNumber: generateAccountNumber("10"),
          title: `${displayName.split(" ")[0] || "Primary"} Current Account`,
          accountType: "checking",
          status: "active",
          balanceCents: 1485e4,
          dailyLimitCents: 5e7,
          currency: "INR"
        }).returning();
        const [treasury] = await tx.insert(accounts).values({
          userId,
          accountNumber: generateAccountNumber("20"),
          title: "Reserve Savings Account",
          accountType: "savings",
          status: "active",
          balanceCents: 824e5,
          dailyLimitCents: 1e8,
          currency: "INR"
        }).returning();
        const checkingEntries = [
          {
            daysAgo: 12,
            txType: "deposit",
            amountCents: 12e6,
            balanceAfterCents: 12e6,
            category: "Capital Injection",
            description: "Opening business capital deposit (NEFT Ref: LXN90124)"
          },
          {
            daysAgo: 10,
            txType: "withdrawal",
            amountCents: 142e4,
            balanceAfterCents: 1058e4,
            category: "Infrastructure",
            description: "Cloud hosting & managed database settlement (IMPS)"
          },
          {
            daysAgo: 8,
            txType: "deposit",
            amountCents: 85e5,
            balanceAfterCents: 1908e4,
            category: "Client Revenue",
            description: "Client invoice #408 received via RTGS settlement"
          },
          {
            daysAgo: 6,
            txType: "withdrawal",
            amountCents: 48e5,
            balanceAfterCents: 1428e4,
            category: "Payroll",
            description: "Monthly team salaries & operations batch (NEFT)"
          },
          {
            daysAgo: 4,
            txType: "withdrawal",
            amountCents: 93e4,
            balanceAfterCents: 1335e4,
            category: "Compliance",
            description: "GST filing & statutory compliance fee (UPI Ref: 61209481)"
          },
          {
            daysAgo: 2,
            txType: "deposit",
            amountCents: 34e5,
            balanceAfterCents: 1675e4,
            category: "Client Revenue",
            description: "Advisory retainer credit via IMPS transfer"
          },
          {
            daysAgo: 1,
            txType: "withdrawal",
            amountCents: 19e5,
            balanceAfterCents: 1485e4,
            category: "Hardware",
            description: "Office workstation & security keys purchase (UPI)"
          }
        ];
        for (const item of checkingEntries) {
          await tx.insert(transactions).values({
            referenceId: generateReferenceId(),
            userId,
            accountId: checking.id,
            txType: item.txType,
            amountCents: item.amountCents,
            balanceAfterCents: item.balanceAfterCents,
            category: item.category,
            description: item.description,
            status: "posted",
            createdAt: new Date(now - item.daysAgo * dayMs)
          });
        }
        const treasuryEntries = [
          {
            daysAgo: 13,
            txType: "deposit",
            amountCents: 75e6,
            balanceAfterCents: 75e6,
            category: "Capital Injection",
            description: "Initial reserve allocation via RTGS transfer"
          },
          {
            daysAgo: 5,
            txType: "deposit",
            amountCents: 74e5,
            balanceAfterCents: 824e5,
            category: "Treasury Yield",
            description: "Quarterly savings interest & liquidity sweep"
          }
        ];
        for (const item of treasuryEntries) {
          await tx.insert(transactions).values({
            referenceId: generateReferenceId(),
            userId,
            accountId: treasury.id,
            txType: item.txType,
            amountCents: item.amountCents,
            balanceAfterCents: item.balanceAfterCents,
            category: item.category,
            description: item.description,
            status: "posted",
            createdAt: new Date(now - item.daysAgo * dayMs)
          });
        }
        const sampleException = new InsufficientFundsError(
          checking.accountNumber,
          1485e4,
          195e5
        );
        await tx.insert(exceptionLogs).values({
          userId,
          exceptionClass: sampleException.exceptionClass,
          errorCode: sampleException.errorCode,
          httpStatus: sampleException.httpStatus,
          operation: "withdrawal",
          accountNumber: checking.accountNumber,
          attemptedAmountCents: 195e5,
          message: sampleException.message,
          detailsJson: JSON.stringify(sampleException.toJSON()),
          isSimulation: true,
          createdAt: new Date(now - 3 * dayMs)
        });
      });
    } catch (error) {
      console.error("Failed to bootstrap starter accounts:", error);
      throw new Error("Unable to initialize user ledger accounts.", {
        cause: error
      });
    }
  }
  async listAccounts(userId) {
    try {
      return await db.select().from(accounts).where(eq2(accounts.userId, userId)).orderBy(accounts.id);
    } catch (error) {
      console.error("Database query failed in listAccounts:", error);
      throw new Error("Unable to retrieve bank accounts.", { cause: error });
    }
  }
  async createAccount(userId, input) {
    const cleanTitle = input.title.trim();
    if (!cleanTitle || cleanTitle.length < 2) {
      throw new InvalidAmountError(0, "Account title must be at least 2 characters.");
    }
    const allowedTypes = ["checking", "savings", "treasury"];
    const accountType = allowedTypes.includes(input.accountType) ? input.accountType : "checking";
    if (typeof input.initialDepositCents !== "number" || !Number.isFinite(input.initialDepositCents) || !Number.isInteger(input.initialDepositCents) || input.initialDepositCents < 0) {
      throw new InvalidAmountError(
        Number.isFinite(input.initialDepositCents) ? input.initialDepositCents : 0,
        "Opening deposit cannot be negative."
      );
    }
    if (typeof input.dailyLimitCents !== "number" || !Number.isFinite(input.dailyLimitCents) || !Number.isInteger(input.dailyLimitCents) || input.dailyLimitCents < 1e4) {
      throw new InvalidAmountError(
        Number.isFinite(input.dailyLimitCents) ? input.dailyLimitCents : 0,
        "Daily debit limit must be at least \u20B9100.00."
      );
    }
    const prefix = accountType === "treasury" ? "20" : accountType === "savings" ? "30" : "10";
    try {
      return await db.transaction(async (tx) => {
        const [created] = await tx.insert(accounts).values({
          userId,
          accountNumber: generateAccountNumber(prefix),
          title: cleanTitle,
          accountType,
          status: "active",
          balanceCents: input.initialDepositCents,
          dailyLimitCents: input.dailyLimitCents,
          currency: "INR"
        }).returning();
        if (input.initialDepositCents > 0) {
          await tx.insert(transactions).values({
            referenceId: generateReferenceId(),
            userId,
            accountId: created.id,
            txType: "deposit",
            amountCents: input.initialDepositCents,
            balanceAfterCents: input.initialDepositCents,
            category: "Opening Deposit",
            description: `Initial funding for ${cleanTitle}`,
            status: "posted"
          });
        }
        return created;
      });
    } catch (error) {
      if (error instanceof LedgerBaseException) throw error;
      console.error("Failed to create account:", error);
      throw new Error("Unable to open bank account.", { cause: error });
    }
  }
  async getUsedTodayCents(tx, accountId) {
    const startOfDay = /* @__PURE__ */ new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const todaysRows = await tx.select().from(transactions).where(
      and(
        eq2(transactions.accountId, accountId),
        gte(transactions.createdAt, startOfDay)
      )
    );
    return todaysRows.filter((r) => r.txType === "withdrawal" || r.txType === "transfer_out").reduce((acc, r) => acc + Number(r.amountCents), 0);
  }
  async deposit(params) {
    const amountCents = validateAmountCents(params.amountCents);
    const cleanKey = params.idempotencyKey?.trim() || void 0;
    try {
      return await db.transaction(async (tx) => {
        if (cleanKey) {
          const dup = await tx.select().from(transactions).where(eq2(transactions.idempotencyKey, cleanKey)).limit(1);
          if (dup.length > 0) {
            throw new DuplicateTransactionError(cleanKey, dup[0].referenceId);
          }
        }
        const [account] = await tx.select().from(accounts).where(eq2(accounts.id, params.accountId)).limit(1);
        if (!account) {
          throw new AccountNotFoundError(`Account #${params.accountId}`);
        }
        if (account.userId !== params.userId && params.actorRole !== "admin") {
          throw new UnauthorizedAccountAccessError(
            account.accountNumber,
            params.actorRole
          );
        }
        if (account.status === "frozen") {
          throw new AccountFrozenError(account.accountNumber, "deposit");
        }
        if (account.status === "closed") {
          throw new AccountClosedError(account.accountNumber);
        }
        const nextBalance = Number(account.balanceCents) + amountCents;
        const [updatedAccount] = await tx.update(accounts).set({ balanceCents: nextBalance, updatedAt: /* @__PURE__ */ new Date() }).where(eq2(accounts.id, account.id)).returning();
        const [ledgerRow] = await tx.insert(transactions).values({
          referenceId: generateReferenceId(),
          idempotencyKey: cleanKey ?? null,
          userId: account.userId,
          accountId: account.id,
          txType: "deposit",
          amountCents,
          balanceAfterCents: nextBalance,
          category: params.category.trim() || "Deposit",
          description: params.description.trim() || "Cash / UPI / NEFT deposit",
          status: "posted"
        }).returning();
        return { account: updatedAccount, transaction: ledgerRow };
      });
    } catch (error) {
      if (error instanceof LedgerBaseException) throw error;
      console.error("Deposit transaction failed:", error);
      throw new Error("Unable to process deposit.", { cause: error });
    }
  }
  async withdraw(params) {
    const amountCents = validateAmountCents(params.amountCents);
    const cleanKey = params.idempotencyKey?.trim() || void 0;
    try {
      return await db.transaction(async (tx) => {
        if (cleanKey) {
          const dup = await tx.select().from(transactions).where(eq2(transactions.idempotencyKey, cleanKey)).limit(1);
          if (dup.length > 0) {
            throw new DuplicateTransactionError(cleanKey, dup[0].referenceId);
          }
        }
        const [account] = await tx.select().from(accounts).where(eq2(accounts.id, params.accountId)).limit(1);
        if (!account) {
          throw new AccountNotFoundError(`Account #${params.accountId}`);
        }
        if (account.userId !== params.userId && params.actorRole !== "admin") {
          throw new UnauthorizedAccountAccessError(
            account.accountNumber,
            params.actorRole
          );
        }
        if (account.status === "frozen") {
          throw new AccountFrozenError(account.accountNumber, "withdrawal");
        }
        if (account.status === "closed") {
          throw new AccountClosedError(account.accountNumber);
        }
        const usedToday = await this.getUsedTodayCents(tx, account.id);
        if (usedToday + amountCents > Number(account.dailyLimitCents)) {
          throw new DailyLimitExceededError(
            account.accountNumber,
            Number(account.dailyLimitCents),
            usedToday,
            amountCents
          );
        }
        if (amountCents > Number(account.balanceCents)) {
          throw new InsufficientFundsError(
            account.accountNumber,
            Number(account.balanceCents),
            amountCents
          );
        }
        const nextBalance = Number(account.balanceCents) - amountCents;
        const [updatedAccount] = await tx.update(accounts).set({ balanceCents: nextBalance, updatedAt: /* @__PURE__ */ new Date() }).where(eq2(accounts.id, account.id)).returning();
        const [ledgerRow] = await tx.insert(transactions).values({
          referenceId: generateReferenceId(),
          idempotencyKey: cleanKey ?? null,
          userId: account.userId,
          accountId: account.id,
          txType: "withdrawal",
          amountCents,
          balanceAfterCents: nextBalance,
          category: params.category.trim() || "Disbursement",
          description: params.description.trim() || "Account withdrawal",
          status: "posted"
        }).returning();
        return { account: updatedAccount, transaction: ledgerRow };
      });
    } catch (error) {
      if (error instanceof LedgerBaseException) throw error;
      console.error("Withdrawal transaction failed:", error);
      throw new Error("Unable to process withdrawal.", { cause: error });
    }
  }
  async transfer(params) {
    const amountCents = validateAmountCents(params.amountCents);
    const cleanKey = params.idempotencyKey?.trim() || void 0;
    const targetNumber = params.toAccountNumber.trim().toUpperCase();
    try {
      return await db.transaction(async (tx) => {
        if (cleanKey) {
          const dup = await tx.select().from(transactions).where(eq2(transactions.idempotencyKey, cleanKey)).limit(1);
          if (dup.length > 0) {
            throw new DuplicateTransactionError(cleanKey, dup[0].referenceId);
          }
        }
        const [source] = await tx.select().from(accounts).where(eq2(accounts.id, params.fromAccountId)).limit(1);
        if (!source) {
          throw new AccountNotFoundError(`Account #${params.fromAccountId}`);
        }
        if (source.userId !== params.userId && params.actorRole !== "admin") {
          throw new UnauthorizedAccountAccessError(
            source.accountNumber,
            params.actorRole
          );
        }
        const [dest] = await tx.select().from(accounts).where(eq2(accounts.accountNumber, targetNumber)).limit(1);
        if (!dest) {
          throw new AccountNotFoundError(targetNumber || "EMPTY_TARGET");
        }
        if (dest.userId !== params.userId && params.actorRole !== "admin") {
          throw new UnauthorizedAccountAccessError(
            dest.accountNumber,
            params.actorRole
          );
        }
        if (source.id === dest.id) {
          throw new SameAccountTransferError(source.accountNumber);
        }
        if (source.currency !== dest.currency) {
          throw new CurrencyMismatchError(source.currency, dest.currency);
        }
        if (source.status === "frozen") {
          throw new AccountFrozenError(source.accountNumber, "outgoing transfer");
        }
        if (source.status === "closed") {
          throw new AccountClosedError(source.accountNumber);
        }
        if (dest.status === "frozen") {
          throw new AccountFrozenError(dest.accountNumber, "incoming transfer");
        }
        if (dest.status === "closed") {
          throw new AccountClosedError(dest.accountNumber);
        }
        const usedToday = await this.getUsedTodayCents(tx, source.id);
        if (usedToday + amountCents > Number(source.dailyLimitCents)) {
          throw new DailyLimitExceededError(
            source.accountNumber,
            Number(source.dailyLimitCents),
            usedToday,
            amountCents
          );
        }
        if (amountCents > Number(source.balanceCents)) {
          throw new InsufficientFundsError(
            source.accountNumber,
            Number(source.balanceCents),
            amountCents
          );
        }
        const nextSourceBalance = Number(source.balanceCents) - amountCents;
        const nextDestBalance = Number(dest.balanceCents) + amountCents;
        const [updatedSource] = await tx.update(accounts).set({ balanceCents: nextSourceBalance, updatedAt: /* @__PURE__ */ new Date() }).where(eq2(accounts.id, source.id)).returning();
        const [updatedDest] = await tx.update(accounts).set({ balanceCents: nextDestBalance, updatedAt: /* @__PURE__ */ new Date() }).where(eq2(accounts.id, dest.id)).returning();
        const note = params.description.trim() || `Internal transfer to ${dest.accountNumber}`;
        const [debitEntry] = await tx.insert(transactions).values({
          referenceId: generateReferenceId(),
          idempotencyKey: cleanKey ?? null,
          userId: source.userId,
          accountId: source.id,
          counterpartyAccountId: dest.id,
          counterpartyAccountNumber: dest.accountNumber,
          txType: "transfer_out",
          amountCents,
          balanceAfterCents: nextSourceBalance,
          category: "Internal Transfer",
          description: note,
          status: "posted"
        }).returning();
        const [creditEntry] = await tx.insert(transactions).values({
          referenceId: generateReferenceId(),
          idempotencyKey: cleanKey ? `${cleanKey}-credit` : null,
          userId: dest.userId,
          accountId: dest.id,
          counterpartyAccountId: source.id,
          counterpartyAccountNumber: source.accountNumber,
          txType: "transfer_in",
          amountCents,
          balanceAfterCents: nextDestBalance,
          category: "Internal Transfer",
          description: `Transfer received from ${source.accountNumber}`,
          status: "posted"
        }).returning();
        return {
          sourceAccount: updatedSource,
          destinationAccount: updatedDest,
          debitEntry,
          creditEntry
        };
      });
    } catch (error) {
      if (error instanceof LedgerBaseException) throw error;
      console.error("Transfer transaction failed:", error);
      throw new Error("Unable to process fund transfer.", { cause: error });
    }
  }
  async updateAccountStatus(userId, actorRole, accountId, nextStatus) {
    try {
      return await db.transaction(async (tx) => {
        const [account] = await tx.select().from(accounts).where(eq2(accounts.id, accountId)).limit(1);
        if (!account) {
          throw new AccountNotFoundError(`Account #${accountId}`);
        }
        if (account.userId !== userId && actorRole !== "admin") {
          throw new UnauthorizedAccountAccessError(account.accountNumber, actorRole);
        }
        if (account.status === "closed") {
          throw new AccountClosedError(account.accountNumber);
        }
        if (nextStatus === "closed" && Number(account.balanceCents) !== 0) {
          throw new AccountClosedError(
            account.accountNumber,
            `Cannot close ${account.accountNumber} while balance is ${formatInrFromPaise(Number(account.balanceCents))}. Transfer or withdraw funds to \u20B90.00 first.`
          );
        }
        const [updated] = await tx.update(accounts).set({ status: nextStatus, updatedAt: /* @__PURE__ */ new Date() }).where(eq2(accounts.id, account.id)).returning();
        return updated;
      });
    } catch (error) {
      if (error instanceof LedgerBaseException) throw error;
      console.error("Failed to update account status:", error);
      throw new Error("Unable to update account status.", { cause: error });
    }
  }
  async listTransactions(userId, accountId) {
    try {
      const conditions = [eq2(transactions.userId, userId)];
      if (accountId) {
        conditions.push(eq2(transactions.accountId, accountId));
      }
      return await db.select().from(transactions).where(and(...conditions)).orderBy(desc(transactions.createdAt), desc(transactions.id)).limit(200);
    } catch (error) {
      console.error("Database query failed in listTransactions:", error);
      throw new Error("Unable to load ledger transactions.", { cause: error });
    }
  }
  async listExceptions(userId) {
    try {
      return await db.select().from(exceptionLogs).where(eq2(exceptionLogs.userId, userId)).orderBy(desc(exceptionLogs.createdAt), desc(exceptionLogs.id)).limit(100);
    } catch (error) {
      console.error("Database query failed in listExceptions:", error);
      throw new Error("Unable to load exception audit logs.", { cause: error });
    }
  }
  async simulateException(userId, actorRole, scenario, accountId) {
    const userAccounts = await this.listAccounts(userId);
    const selectedAccount = userAccounts.find((a) => a.id === accountId) || userAccounts[0];
    const accNumber = selectedAccount?.accountNumber || "LX-1000-0000";
    const balanceCents = Number(selectedAccount?.balanceCents ?? 2485e3);
    const dailyLimitCents = Number(selectedAccount?.dailyLimitCents ?? 15e5);
    let thrown;
    let operation = "simulation";
    let attemptedAmountCents = null;
    switch (scenario) {
      case "insufficient_funds":
        operation = "withdrawal";
        attemptedAmountCents = balanceCents + 5e5;
        thrown = new InsufficientFundsError(
          accNumber,
          balanceCents,
          attemptedAmountCents
        );
        break;
      case "frozen_account":
        operation = "transfer";
        attemptedAmountCents = 125e3;
        thrown = new AccountFrozenError(accNumber, "outgoing transfer");
        break;
      case "daily_limit":
        operation = "withdrawal";
        attemptedAmountCents = dailyLimitCents + 25e4;
        thrown = new DailyLimitExceededError(
          accNumber,
          dailyLimitCents,
          dailyLimitCents - 5e4,
          3e5
        );
        break;
      case "invalid_amount":
        operation = "deposit";
        attemptedAmountCents = -25e3;
        thrown = new InvalidAmountError(
          -25e3,
          "Transaction amount (-\u20B9250.00) must be strictly positive and finite."
        );
        break;
      case "same_account_transfer":
        operation = "transfer";
        attemptedAmountCents = 5e4;
        thrown = new SameAccountTransferError(accNumber);
        break;
      case "duplicate_idempotency":
        operation = "transfer";
        attemptedAmountCents = 15e4;
        thrown = new DuplicateTransactionError(
          "idem-991a-48c2",
          "TX-20261203-A81F2C"
        );
        break;
      case "account_not_found":
        operation = "account_lookup";
        thrown = new AccountNotFoundError("LX-9999-0000");
        break;
      case "unauthorized_access":
        operation = "account_access";
        thrown = new UnauthorizedAccountAccessError("LX-8801-9942", actorRole);
        break;
      case "closed_account":
        operation = "account_close";
        attemptedAmountCents = balanceCents;
        thrown = new AccountClosedError(
          accNumber,
          `Cannot close ${accNumber} while balance is ${formatInrFromPaise(balanceCents)}.`
        );
        break;
      case "currency_mismatch":
        operation = "transfer";
        attemptedAmountCents = 1e5;
        thrown = new CurrencyMismatchError("INR", "EUR");
        break;
      default:
        thrown = new InvalidAmountError(0, `Unknown simulation scenario: ${scenario}`);
    }
    const logRow = await this.logException(
      userId,
      thrown,
      operation,
      accNumber,
      attemptedAmountCents,
      true
    );
    return {
      exception: thrown.toJSON(),
      logRow
    };
  }
  async computeAnalytics(userId) {
    const [userAccounts, txRows, exRows] = await Promise.all([
      this.listAccounts(userId),
      this.listTransactions(userId),
      this.listExceptions(userId)
    ]);
    const totalBalanceCents = userAccounts.reduce(
      (sum, a) => sum + Number(a.balanceCents),
      0
    );
    const inflows = txRows.filter(
      (t) => t.txType === "deposit" || t.txType === "transfer_in"
    );
    const outflows = txRows.filter(
      (t) => t.txType === "withdrawal" || t.txType === "transfer_out"
    );
    const totalInflowCents = inflows.reduce((s, t) => s + Number(t.amountCents), 0);
    const totalOutflowCents = outflows.reduce((s, t) => s + Number(t.amountCents), 0);
    const dailyMap = /* @__PURE__ */ new Map();
    for (const tx of [...txRows].reverse()) {
      const dateStr = new Date(tx.createdAt).toISOString().slice(0, 10);
      const bucket = dailyMap.get(dateStr) || {
        date: dateStr,
        inflowCents: 0,
        outflowCents: 0,
        netCents: 0
      };
      const amt = Number(tx.amountCents);
      if (tx.txType === "deposit" || tx.txType === "transfer_in") {
        bucket.inflowCents += amt;
        bucket.netCents += amt;
      } else {
        bucket.outflowCents += amt;
        bucket.netCents -= amt;
      }
      dailyMap.set(dateStr, bucket);
    }
    const sortedDays = Array.from(dailyMap.values()).sort(
      (a, b) => a.date.localeCompare(b.date)
    );
    const cashflowSeries = sortedDays.map((day, idx) => {
      const windowSlice = sortedDays.slice(Math.max(0, idx - 2), idx + 1);
      const rollingAvgNet = windowSlice.reduce((s, d) => s + d.netCents, 0) / windowSlice.length;
      return {
        date: day.date.slice(5),
        fullDate: day.date,
        inflow: Number((day.inflowCents / 100).toFixed(2)),
        outflow: Number((day.outflowCents / 100).toFixed(2)),
        netFlow: Number((day.netCents / 100).toFixed(2)),
        rollingAvg: Number((rollingAvgNet / 100).toFixed(2))
      };
    });
    const categoryTotals = /* @__PURE__ */ new Map();
    for (const tx of txRows) {
      const prev = categoryTotals.get(tx.category) || 0;
      categoryTotals.set(tx.category, prev + Number(tx.amountCents));
    }
    const categoryBreakdown = Array.from(categoryTotals.entries()).map(([category, cents]) => ({
      category,
      amount: Number((cents / 100).toFixed(2))
    })).sort((a, b) => b.amount - a.amount);
    const amounts = txRows.map((t) => Number(t.amountCents) / 100);
    const n = amounts.length;
    const meanAmount = n > 0 ? amounts.reduce((a, b) => a + b, 0) / n : 0;
    const sortedAmounts = [...amounts].sort((a, b) => a - b);
    const medianAmount = n === 0 ? 0 : n % 2 === 1 ? sortedAmounts[Math.floor(n / 2)] : (sortedAmounts[n / 2 - 1] + sortedAmounts[n / 2]) / 2;
    const variance = n > 1 ? amounts.reduce((sum, x) => sum + (x - meanAmount) ** 2, 0) / (n - 1) : 0;
    const stdDevAmount = Math.sqrt(variance);
    const anomalies = txRows.map((tx) => {
      const val = Number(tx.amountCents) / 100;
      const zScore = stdDevAmount > 0 ? (val - meanAmount) / stdDevAmount : 0;
      return {
        id: tx.id,
        referenceId: tx.referenceId,
        txType: tx.txType,
        category: tx.category,
        description: tx.description,
        amount: val,
        zScore: Number(zScore.toFixed(2)),
        createdAt: tx.createdAt
      };
    }).filter((item) => Math.abs(item.zScore) >= 1.4).slice(0, 5);
    const exceptionCounts = /* @__PURE__ */ new Map();
    for (const ex of exRows) {
      exceptionCounts.set(
        ex.exceptionClass,
        (exceptionCounts.get(ex.exceptionClass) || 0) + 1
      );
    }
    const exceptionDistribution = Array.from(exceptionCounts.entries()).map(([exceptionClass, count]) => ({ exceptionClass, count })).sort((a, b) => b.count - a.count);
    return {
      summary: {
        totalBalance: Number((totalBalanceCents / 100).toFixed(2)),
        totalInflow: Number((totalInflowCents / 100).toFixed(2)),
        totalOutflow: Number((totalOutflowCents / 100).toFixed(2)),
        netFlow: Number(((totalInflowCents - totalOutflowCents) / 100).toFixed(2)),
        transactionCount: n,
        exceptionCount: exRows.length,
        meanTransaction: Number(meanAmount.toFixed(2)),
        medianTransaction: Number(medianAmount.toFixed(2)),
        stdDevTransaction: Number(stdDevAmount.toFixed(2))
      },
      cashflowSeries,
      categoryBreakdown,
      anomalies,
      exceptionDistribution
    };
  }
};
var ledgerService = new BankingLedgerService();

// src/server/app.ts
dotenv.config();
var app = express();
app.use(express.json({ limit: "1mb" }));
function parseAmountToPaise(raw) {
  if (raw === void 0 || raw === null || raw === "") return NaN;
  const str = String(raw).trim().replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(str)) {
    const num = Number(str);
    return Number.isFinite(num) ? Math.round(num * 100) : NaN;
  }
  const negative = str.startsWith("-");
  const unsigned = negative ? str.slice(1) : str;
  const [wholePart, fracPart = ""] = unsigned.split(".");
  if (fracPart.length > 2) {
    const num = Number(str);
    return Number.isFinite(num) ? Math.round(num * 100) : NaN;
  }
  const rupees = Number(wholePart);
  const paise = Number(fracPart.padEnd(2, "0"));
  if (!Number.isSafeInteger(rupees) || !Number.isSafeInteger(paise)) return NaN;
  const total = rupees * 100 + paise;
  return negative ? -total : total;
}
async function handleLedgerError(req, res, error, operation, accountNumber, attemptedAmountCents) {
  if (error instanceof LedgerBaseException) {
    if (req.dbUser) {
      await ledgerService.logException(
        req.dbUser.id,
        error,
        operation,
        accountNumber,
        attemptedAmountCents,
        false
      );
    }
    return res.status(error.httpStatus).json({
      error: error.message,
      exception: error.toJSON()
    });
  }
  console.error(`Unhandled error in ${operation}:`, error);
  return res.status(500).json({
    error: "Internal ledger server error.",
    exception: {
      exceptionClass: "LedgerInternalError",
      errorCode: "ERR_LEDGER_INTERNAL",
      httpStatus: 500,
      message: "An unexpected error occurred while processing the ledger request."
    }
  });
}
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "LedgerX Banking Engine" });
});
app.post("/api/auth/session", async (req, res) => {
  try {
    const rawEmail = String(req.body?.email ?? "").trim().toLowerCase();
    const rawName = String(req.body?.displayName ?? "").trim();
    if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) || rawEmail.length > 120) {
      return res.status(400).json({
        error: "Please enter a valid email address."
      });
    }
    if (rawName && (rawName.length < 2 || rawName.length > 80)) {
      return res.status(400).json({
        error: "Name must be between 2 and 80 characters."
      });
    }
    const uid = `local-${crypto3.createHash("sha256").update(rawEmail).digest("hex").slice(0, 20)}`;
    const dbUser = await getOrCreateUser(uid, rawEmail, rawName || void 0);
    await ledgerService.bootstrapStarterAccountsIfEmpty(
      dbUser.id,
      dbUser.displayName
    );
    const token = createSessionToken({
      uid: dbUser.uid,
      email: dbUser.email,
      displayName: dbUser.displayName
    });
    return res.json({ token, user: dbUser });
  } catch (error) {
    console.error("Failed to create sign-in session:", error);
    return res.status(500).json({
      error: "Unable to sign you in right now. Please try again."
    });
  }
});
app.get("/api/auth/me", requireAuth, async (req, res) => {
  try {
    const dbUser = req.dbUser;
    await ledgerService.bootstrapStarterAccountsIfEmpty(
      dbUser.id,
      dbUser.displayName
    );
    res.json({ user: dbUser });
  } catch (error) {
    return handleLedgerError(req, res, error, "auth_me");
  }
});
app.patch(
  "/api/user/profile",
  requireAuth,
  async (req, res) => {
    try {
      const rawName = String(req.body?.displayName ?? "").trim();
      if (rawName.length < 2 || rawName.length > 80) {
        return res.status(400).json({ error: "Please enter a valid name between 2 and 80 characters." });
      }
      const [updated] = await db.update(users).set({ displayName: rawName }).where(eq3(users.id, req.dbUser.id)).returning();
      res.json({ user: updated });
    } catch (error) {
      return handleLedgerError(req, res, error, "update_profile");
    }
  }
);
app.get("/api/accounts", requireAuth, async (req, res) => {
  try {
    if (!pool) {
      await ledgerService.bootstrapStarterAccountsIfEmpty(
        req.dbUser.id,
        req.dbUser.displayName
      );
    }
    const list = await ledgerService.listAccounts(req.dbUser.id);
    res.json({ accounts: list });
  } catch (error) {
    return handleLedgerError(req, res, error, "list_accounts");
  }
});
app.post("/api/accounts", requireAuth, async (req, res) => {
  try {
    const {
      title,
      accountType,
      initialDepositInr,
      initialDepositDollars,
      dailyLimitInr,
      dailyLimitDollars
    } = req.body ?? {};
    const rawDeposit = initialDepositInr ?? initialDepositDollars ?? 0;
    const rawLimit = dailyLimitInr ?? dailyLimitDollars ?? 1e5;
    const initialDepositCents = parseAmountToPaise(rawDeposit);
    const dailyLimitCents = parseAmountToPaise(rawLimit);
    const created = await ledgerService.createAccount(req.dbUser.id, {
      title: String(title ?? ""),
      accountType: String(accountType ?? "checking"),
      initialDepositCents,
      dailyLimitCents
    });
    res.status(201).json({ account: created });
  } catch (error) {
    return handleLedgerError(req, res, error, "create_account");
  }
});
app.patch(
  "/api/accounts/:id/status",
  requireAuth,
  async (req, res) => {
    const accountId = Number(req.params.id);
    try {
      const status = req.body?.status;
      if (!["active", "frozen", "closed"].includes(status)) {
        return res.status(400).json({ error: "Invalid account status." });
      }
      const updated = await ledgerService.updateAccountStatus(
        req.dbUser.id,
        req.dbUser.role,
        accountId,
        status
      );
      res.json({ account: updated });
    } catch (error) {
      return handleLedgerError(req, res, error, "update_account_status");
    }
  }
);
app.get(
  "/api/transactions",
  requireAuth,
  async (req, res) => {
    try {
      const accountId = req.query.accountId ? Number(req.query.accountId) : void 0;
      const list = await ledgerService.listTransactions(
        req.dbUser.id,
        accountId
      );
      res.json({ transactions: list });
    } catch (error) {
      return handleLedgerError(req, res, error, "list_transactions");
    }
  }
);
app.post(
  "/api/transactions/deposit",
  requireAuth,
  async (req, res) => {
    const amountCents = parseAmountToPaise(
      req.body?.amountInr ?? req.body?.amountDollars
    );
    try {
      const result = await ledgerService.deposit({
        userId: req.dbUser.id,
        actorRole: req.dbUser.role,
        accountId: Number(req.body?.accountId),
        amountCents,
        description: String(req.body?.description ?? ""),
        category: String(req.body?.category ?? "Deposit"),
        idempotencyKey: typeof req.body?.idempotencyKey === "string" ? req.body.idempotencyKey : void 0
      });
      res.status(201).json(result);
    } catch (error) {
      return handleLedgerError(
        req,
        res,
        error,
        "deposit",
        void 0,
        Number.isFinite(amountCents) ? amountCents : void 0
      );
    }
  }
);
app.post(
  "/api/transactions/withdraw",
  requireAuth,
  async (req, res) => {
    const amountCents = parseAmountToPaise(
      req.body?.amountInr ?? req.body?.amountDollars
    );
    try {
      const result = await ledgerService.withdraw({
        userId: req.dbUser.id,
        actorRole: req.dbUser.role,
        accountId: Number(req.body?.accountId),
        amountCents,
        description: String(req.body?.description ?? ""),
        category: String(req.body?.category ?? "Disbursement"),
        idempotencyKey: typeof req.body?.idempotencyKey === "string" ? req.body.idempotencyKey : void 0
      });
      res.status(201).json(result);
    } catch (error) {
      return handleLedgerError(
        req,
        res,
        error,
        "withdrawal",
        void 0,
        Number.isFinite(amountCents) ? amountCents : void 0
      );
    }
  }
);
app.post(
  "/api/transactions/transfer",
  requireAuth,
  async (req, res) => {
    const amountCents = parseAmountToPaise(
      req.body?.amountInr ?? req.body?.amountDollars
    );
    try {
      const result = await ledgerService.transfer({
        userId: req.dbUser.id,
        actorRole: req.dbUser.role,
        fromAccountId: Number(req.body?.fromAccountId),
        toAccountNumber: String(req.body?.toAccountNumber ?? ""),
        amountCents,
        description: String(req.body?.description ?? ""),
        idempotencyKey: typeof req.body?.idempotencyKey === "string" ? req.body.idempotencyKey : void 0
      });
      res.status(201).json(result);
    } catch (error) {
      return handleLedgerError(
        req,
        res,
        error,
        "transfer",
        String(req.body?.toAccountNumber ?? ""),
        Number.isFinite(amountCents) ? amountCents : void 0
      );
    }
  }
);
app.get(
  "/api/analytics",
  requireAuth,
  async (req, res) => {
    try {
      const analytics = await ledgerService.computeAnalytics(req.dbUser.id);
      res.json(analytics);
    } catch (error) {
      return handleLedgerError(req, res, error, "analytics");
    }
  }
);
app.get(
  "/api/exceptions",
  requireAuth,
  async (req, res) => {
    try {
      const logs = await ledgerService.listExceptions(req.dbUser.id);
      res.json({
        catalog: EXCEPTION_CATALOG,
        logs
      });
    } catch (error) {
      return handleLedgerError(req, res, error, "list_exceptions");
    }
  }
);
app.post(
  "/api/exceptions/simulate",
  requireAuth,
  async (req, res) => {
    try {
      const scenario = String(req.body?.scenario ?? "insufficient_funds");
      const accountId = req.body?.accountId ? Number(req.body.accountId) : void 0;
      const result = await ledgerService.simulateException(
        req.dbUser.id,
        req.dbUser.role,
        scenario,
        accountId
      );
      res.status(200).json(result);
    } catch (error) {
      return handleLedgerError(req, res, error, "simulate_exception");
    }
  }
);
app.get("/api/openapi.json", (_req, res) => {
  res.json({
    openapi: "3.1.0",
    info: {
      title: "LedgerX Banking Ledger API",
      version: "1.0.0",
      description: "ACID-compliant financial ledger REST API backed by PostgreSQL, Drizzle ORM, authentication, and custom OOP exception classes."
    },
    paths: {
      "/api/accounts": {
        get: { summary: "List authenticated user bank accounts (INR)" },
        post: { summary: "Open a new Current, Savings, or Reserve Current INR account" }
      },
      "/api/accounts/{id}/status": {
        patch: { summary: "Freeze, unfreeze, or close a bank account" }
      },
      "/api/transactions": {
        get: { summary: "Query immutable ledger transactions" }
      },
      "/api/transactions/deposit": {
        post: { summary: "Post an atomic deposit with idempotency verification" }
      },
      "/api/transactions/withdraw": {
        post: {
          summary: "Post a withdrawal enforcing InsufficientFundsError & DailyLimitExceededError"
        }
      },
      "/api/transactions/transfer": {
        post: {
          summary: "Execute double-entry internal transfer enforcing SameAccountTransferError & AccountFrozenError"
        }
      },
      "/api/analytics": {
        get: {
          summary: "Compute cashflow time series, rolling averages, standard deviation, and Z-score anomalies"
        }
      },
      "/api/exceptions": {
        get: { summary: "Retrieve custom exception catalog and audit log" }
      },
      "/api/exceptions/simulate": {
        post: {
          summary: "Trigger and inspect structured custom exceptions against live accounts"
        }
      }
    }
  });
});
app.get("/api/python-reference", async (_req, res) => {
  try {
    const candidates = [
      path2.resolve(process.cwd(), "python", "ledger_exceptions.py")
    ];
    if (typeof import.meta?.url === "string") {
      const baseDir = path2.dirname(fileURLToPath(import.meta.url));
      candidates.push(
        path2.resolve(baseDir, "..", "python", "ledger_exceptions.py"),
        path2.resolve(baseDir, "..", "..", "python", "ledger_exceptions.py")
      );
    }
    const found = candidates.find((p) => existsSync2(p));
    if (!found) {
      return res.status(404).json({ error: "Python reference module not found." });
    }
    const code = await fs.readFile(found, "utf-8");
    res.json({ filename: "python/ledger_exceptions.py", code });
  } catch (error) {
    console.error("Failed to read Python reference module:", error);
    res.status(500).json({ error: "Unable to load Python reference module." });
  }
});

// src/server/vercelEntry.ts
function handler(req, res) {
  return app(req, res);
}
export {
  handler as default
};
