import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Account Holder'),
  role: text('role').notNull().default('customer'), // 'admin' | 'auditor' | 'customer'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const accounts = pgTable('accounts', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  accountNumber: text('account_number').notNull().unique(),
  title: text('title').notNull(),
  accountType: text('account_type').notNull().default('checking'), // 'checking' | 'savings' | 'treasury'
  status: text('status').notNull().default('active'), // 'active' | 'frozen' | 'closed'
  balanceCents: bigint('balance_cents', { mode: 'number' }).notNull().default(0),
  dailyLimitCents: bigint('daily_limit_cents', { mode: 'number' })
    .notNull()
    .default(1000000),
  currency: text('currency').notNull().default('INR'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const transactions = pgTable('transactions', {
  id: serial('id').primaryKey(),
  referenceId: text('reference_id').notNull().unique(),
  idempotencyKey: text('idempotency_key').unique(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  accountId: integer('account_id')
    .references(() => accounts.id)
    .notNull(),
  counterpartyAccountId: integer('counterparty_account_id').references(
    () => accounts.id
  ),
  counterpartyAccountNumber: text('counterparty_account_number'),
  txType: text('tx_type').notNull(), // 'deposit' | 'withdrawal' | 'transfer_out' | 'transfer_in'
  amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
  balanceAfterCents: bigint('balance_after_cents', { mode: 'number' }).notNull(),
  category: text('category').notNull().default('General'),
  description: text('description').notNull(),
  status: text('status').notNull().default('posted'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const exceptionLogs = pgTable('exception_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  exceptionClass: text('exception_class').notNull(),
  errorCode: text('error_code').notNull(),
  httpStatus: integer('http_status').notNull(),
  operation: text('operation').notNull(),
  accountNumber: text('account_number'),
  attemptedAmountCents: bigint('attempted_amount_cents', { mode: 'number' }),
  message: text('message').notNull(),
  detailsJson: text('details_json').notNull(),
  isSimulation: boolean('is_simulation').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  accounts: many(accounts),
  transactions: many(transactions),
  exceptionLogs: many(exceptionLogs),
}));

export const accountsRelations = relations(accounts, ({ one, many }) => ({
  owner: one(users, {
    fields: [accounts.userId],
    references: [users.id],
  }),
  transactions: many(transactions),
}));

export const transactionsRelations = relations(transactions, ({ one }) => ({
  owner: one(users, {
    fields: [transactions.userId],
    references: [users.id],
  }),
  account: one(accounts, {
    fields: [transactions.accountId],
    references: [accounts.id],
  }),
}));

export const exceptionLogsRelations = relations(exceptionLogs, ({ one }) => ({
  owner: one(users, {
    fields: [exceptionLogs.userId],
    references: [users.id],
  }),
}));
