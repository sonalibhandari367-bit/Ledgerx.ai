import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { eq } from 'drizzle-orm';
import express, { type Request, type Response } from 'express';
import { db, pool } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { getOrCreateUser } from '../db/users.ts';
import {
  type AuthRequest,
  createSessionToken,
  requireAuth,
} from '../middleware/auth.ts';
import { EXCEPTION_CATALOG, LedgerBaseException } from './exceptions.ts';
import { ledgerService } from './ledgerEngine.ts';

dotenv.config();

export const app = express();

app.use(express.json({ limit: '1mb' }));

/**
 * Exact decimal string/number to integer paise converter without float drift.
 * Accepts numbers or strings like "150000.50" or "-250.00".
 */
function parseAmountToPaise(raw: unknown): number {
  if (raw === undefined || raw === null || raw === '') return NaN;
  const str = String(raw).trim().replace(/,/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(str)) {
    const num = Number(str);
    return Number.isFinite(num) ? Math.round(num * 100) : NaN;
  }
  const negative = str.startsWith('-');
  const unsigned = negative ? str.slice(1) : str;
  const [wholePart, fracPart = ''] = unsigned.split('.');
  if (fracPart.length > 2) {
    const num = Number(str);
    return Number.isFinite(num) ? Math.round(num * 100) : NaN;
  }
  const rupees = Number(wholePart);
  const paise = Number(fracPart.padEnd(2, '0'));
  if (!Number.isSafeInteger(rupees) || !Number.isSafeInteger(paise)) return NaN;
  const total = rupees * 100 + paise;
  return negative ? -total : total;
}

async function handleLedgerError(
  req: AuthRequest,
  res: Response,
  error: unknown,
  operation: string,
  accountNumber?: string,
  attemptedAmountCents?: number
) {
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
      exception: error.toJSON(),
    });
  }
  console.error(`Unhandled error in ${operation}:`, error);
  return res.status(500).json({
    error: 'Internal ledger server error.',
    exception: {
      exceptionClass: 'LedgerInternalError',
      errorCode: 'ERR_LEDGER_INTERNAL',
      httpStatus: 500,
      message: 'An unexpected error occurred while processing the ledger request.',
    },
  });
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'LedgerX Banking Engine' });
});

// Email / Demo session sign-in
app.post('/api/auth/session', async (req: Request, res: Response) => {
  try {
    const rawEmail = String(req.body?.email ?? '').trim().toLowerCase();
    const rawName = String(req.body?.displayName ?? '').trim();

    if (
      !rawEmail ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ||
      rawEmail.length > 120
    ) {
      return res.status(400).json({
        error: 'Please enter a valid email address.',
      });
    }

    if (rawName && (rawName.length < 2 || rawName.length > 80)) {
      return res.status(400).json({
        error: 'Name must be between 2 and 80 characters.',
      });
    }

    const uid = `local-${crypto.createHash('sha256').update(rawEmail).digest('hex').slice(0, 20)}`;
    const dbUser = await getOrCreateUser(uid, rawEmail, rawName || undefined);
    await ledgerService.bootstrapStarterAccountsIfEmpty(
      dbUser.id,
      dbUser.displayName
    );

    const token = createSessionToken({
      uid: dbUser.uid,
      email: dbUser.email,
      displayName: dbUser.displayName,
    });

    return res.json({ token, user: dbUser });
  } catch (error) {
    console.error('Failed to create sign-in session:', error);
    return res.status(500).json({
      error: 'Unable to sign you in right now. Please try again.',
    });
  }
});

// Current authenticated user + automatic starter account bootstrap
app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const dbUser = req.dbUser!;
    await ledgerService.bootstrapStarterAccountsIfEmpty(
      dbUser.id,
      dbUser.displayName
    );
    res.json({ user: dbUser });
  } catch (error) {
    return handleLedgerError(req, res, error, 'auth_me');
  }
});

app.patch(
  '/api/user/profile',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const rawName = String(req.body?.displayName ?? '').trim();
      if (rawName.length < 2 || rawName.length > 80) {
        return res
          .status(400)
          .json({ error: 'Please enter a valid name between 2 and 80 characters.' });
      }
      const [updated] = await db
        .update(users)
        .set({ displayName: rawName })
        .where(eq(users.id, req.dbUser!.id))
        .returning();
      res.json({ user: updated });
    } catch (error) {
      return handleLedgerError(req, res, error, 'update_profile');
    }
  }
);

// Accounts
app.get('/api/accounts', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    if (!pool) {
      await ledgerService.bootstrapStarterAccountsIfEmpty(
        req.dbUser!.id,
        req.dbUser!.displayName
      );
    }
    const list = await ledgerService.listAccounts(req.dbUser!.id);
    res.json({ accounts: list });
  } catch (error) {
    return handleLedgerError(req, res, error, 'list_accounts');
  }
});

app.post('/api/accounts', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const {
      title,
      accountType,
      initialDepositInr,
      initialDepositDollars,
      dailyLimitInr,
      dailyLimitDollars,
    } = req.body ?? {};
    const rawDeposit = initialDepositInr ?? initialDepositDollars ?? 0;
    const rawLimit = dailyLimitInr ?? dailyLimitDollars ?? 100000;
    const initialDepositCents = parseAmountToPaise(rawDeposit);
    const dailyLimitCents = parseAmountToPaise(rawLimit);

    const created = await ledgerService.createAccount(req.dbUser!.id, {
      title: String(title ?? ''),
      accountType: String(accountType ?? 'checking'),
      initialDepositCents,
      dailyLimitCents,
    });
    res.status(201).json({ account: created });
  } catch (error) {
    return handleLedgerError(req, res, error, 'create_account');
  }
});

app.patch(
  '/api/accounts/:id/status',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const accountId = Number(req.params.id);
    try {
      const status = req.body?.status;
      if (!['active', 'frozen', 'closed'].includes(status)) {
        return res.status(400).json({ error: 'Invalid account status.' });
      }
      const updated = await ledgerService.updateAccountStatus(
        req.dbUser!.id,
        req.dbUser!.role,
        accountId,
        status
      );
      res.json({ account: updated });
    } catch (error) {
      return handleLedgerError(req, res, error, 'update_account_status');
    }
  }
);

// Transactions
app.get(
  '/api/transactions',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const accountId = req.query.accountId
        ? Number(req.query.accountId)
        : undefined;
      const list = await ledgerService.listTransactions(
        req.dbUser!.id,
        accountId
      );
      res.json({ transactions: list });
    } catch (error) {
      return handleLedgerError(req, res, error, 'list_transactions');
    }
  }
);

app.post(
  '/api/transactions/deposit',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const amountCents = parseAmountToPaise(
      req.body?.amountInr ?? req.body?.amountDollars
    );
    try {
      const result = await ledgerService.deposit({
        userId: req.dbUser!.id,
        actorRole: req.dbUser!.role,
        accountId: Number(req.body?.accountId),
        amountCents,
        description: String(req.body?.description ?? ''),
        category: String(req.body?.category ?? 'Deposit'),
        idempotencyKey:
          typeof req.body?.idempotencyKey === 'string'
            ? req.body.idempotencyKey
            : undefined,
      });
      res.status(201).json(result);
    } catch (error) {
      return handleLedgerError(
        req,
        res,
        error,
        'deposit',
        undefined,
        Number.isFinite(amountCents) ? amountCents : undefined
      );
    }
  }
);

app.post(
  '/api/transactions/withdraw',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const amountCents = parseAmountToPaise(
      req.body?.amountInr ?? req.body?.amountDollars
    );
    try {
      const result = await ledgerService.withdraw({
        userId: req.dbUser!.id,
        actorRole: req.dbUser!.role,
        accountId: Number(req.body?.accountId),
        amountCents,
        description: String(req.body?.description ?? ''),
        category: String(req.body?.category ?? 'Disbursement'),
        idempotencyKey:
          typeof req.body?.idempotencyKey === 'string'
            ? req.body.idempotencyKey
            : undefined,
      });
      res.status(201).json(result);
    } catch (error) {
      return handleLedgerError(
        req,
        res,
        error,
        'withdrawal',
        undefined,
        Number.isFinite(amountCents) ? amountCents : undefined
      );
    }
  }
);

app.post(
  '/api/transactions/transfer',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const amountCents = parseAmountToPaise(
      req.body?.amountInr ?? req.body?.amountDollars
    );
    try {
      const result = await ledgerService.transfer({
        userId: req.dbUser!.id,
        actorRole: req.dbUser!.role,
        fromAccountId: Number(req.body?.fromAccountId),
        toAccountNumber: String(req.body?.toAccountNumber ?? ''),
        amountCents,
        description: String(req.body?.description ?? ''),
        idempotencyKey:
          typeof req.body?.idempotencyKey === 'string'
            ? req.body.idempotencyKey
            : undefined,
      });
      res.status(201).json(result);
    } catch (error) {
      return handleLedgerError(
        req,
        res,
        error,
        'transfer',
        String(req.body?.toAccountNumber ?? ''),
        Number.isFinite(amountCents) ? amountCents : undefined
      );
    }
  }
);

// Analytics & Statistical Intelligence
app.get(
  '/api/analytics',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const analytics = await ledgerService.computeAnalytics(req.dbUser!.id);
      res.json(analytics);
    } catch (error) {
      return handleLedgerError(req, res, error, 'analytics');
    }
  }
);

// Custom Exceptions Audit & Interactive Simulator
app.get(
  '/api/exceptions',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const logs = await ledgerService.listExceptions(req.dbUser!.id);
      res.json({
        catalog: EXCEPTION_CATALOG,
        logs,
      });
    } catch (error) {
      return handleLedgerError(req, res, error, 'list_exceptions');
    }
  }
);

app.post(
  '/api/exceptions/simulate',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const scenario = String(req.body?.scenario ?? 'insufficient_funds');
      const accountId = req.body?.accountId
        ? Number(req.body.accountId)
        : undefined;
      const result = await ledgerService.simulateException(
        req.dbUser!.id,
        req.dbUser!.role,
        scenario,
        accountId
      );
      res.status(200).json(result);
    } catch (error) {
      return handleLedgerError(req, res, error, 'simulate_exception');
    }
  }
);

// OpenAPI specification & Python OOP reference
app.get('/api/openapi.json', (_req: Request, res: Response) => {
  res.json({
    openapi: '3.1.0',
    info: {
      title: 'LedgerX Banking Ledger API',
      version: '1.0.0',
      description:
        'ACID-compliant financial ledger REST API backed by PostgreSQL, Drizzle ORM, authentication, and custom OOP exception classes.',
    },
    paths: {
      '/api/accounts': {
        get: { summary: 'List authenticated user bank accounts (INR)' },
        post: { summary: 'Open a new Current, Savings, or Reserve Current INR account' },
      },
      '/api/accounts/{id}/status': {
        patch: { summary: 'Freeze, unfreeze, or close a bank account' },
      },
      '/api/transactions': {
        get: { summary: 'Query immutable ledger transactions' },
      },
      '/api/transactions/deposit': {
        post: { summary: 'Post an atomic deposit with idempotency verification' },
      },
      '/api/transactions/withdraw': {
        post: {
          summary:
            'Post a withdrawal enforcing InsufficientFundsError & DailyLimitExceededError',
        },
      },
      '/api/transactions/transfer': {
        post: {
          summary:
            'Execute double-entry internal transfer enforcing SameAccountTransferError & AccountFrozenError',
        },
      },
      '/api/analytics': {
        get: {
          summary:
            'Compute cashflow time series, rolling averages, standard deviation, and Z-score anomalies',
        },
      },
      '/api/exceptions': {
        get: { summary: 'Retrieve custom exception catalog and audit log' },
      },
      '/api/exceptions/simulate': {
        post: {
          summary:
            'Trigger and inspect structured custom exceptions against live accounts',
        },
      },
    },
  });
});

app.get('/api/python-reference', async (_req: Request, res: Response) => {
  try {
    const candidates = [
      path.resolve(process.cwd(), 'python', 'ledger_exceptions.py'),
    ];
    if (typeof import.meta?.url === 'string') {
      const baseDir = path.dirname(fileURLToPath(import.meta.url));
      candidates.push(
        path.resolve(baseDir, '..', 'python', 'ledger_exceptions.py'),
        path.resolve(baseDir, '..', '..', 'python', 'ledger_exceptions.py')
      );
    }
    const found = candidates.find((p) => existsSync(p));
    if (!found) {
      return res
        .status(404)
        .json({ error: 'Python reference module not found.' });
    }
    const code = await fs.readFile(found, 'utf-8');
    res.json({ filename: 'python/ledger_exceptions.py', code });
  } catch (error) {
    console.error('Failed to read Python reference module:', error);
    res.status(500).json({ error: 'Unable to load Python reference module.' });
  }
});
