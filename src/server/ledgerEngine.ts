import crypto from 'node:crypto';
import { and, desc, eq, gte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { accounts, exceptionLogs, transactions } from '../db/schema.ts';
import {
  AccountClosedError,
  AccountFrozenError,
  AccountNotFoundError,
  CurrencyMismatchError,
  DailyLimitExceededError,
  DuplicateTransactionError,
  formatInrFromPaise,
  InsufficientFundsError,
  InvalidAmountError,
  LedgerBaseException,
  SameAccountTransferError,
  UnauthorizedAccountAccessError,
} from './exceptions.ts';

function generateAccountNumber(prefix: string): string {
  const seg1 = crypto.randomInt(1000, 9999);
  const seg2 = crypto.randomInt(1000, 9999);
  return `LX-${prefix}${String(seg1).slice(0, 2)}-${seg2}`;
}

function generateReferenceId(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `TX-${datePart}-${randPart}`;
}

function validateAmountCents(amountCents: unknown): number {
  if (
    typeof amountCents !== 'number' ||
    !Number.isFinite(amountCents) ||
    !Number.isInteger(amountCents) ||
    amountCents <= 0
  ) {
    const safeAttempt = typeof amountCents === 'number' && Number.isFinite(amountCents)
      ? Math.round(amountCents)
      : 0;
    throw new InvalidAmountError(
      safeAttempt,
      'Transaction amount must be a positive integer number of paise greater than ₹0.00.'
    );
  }
  return amountCents;
}

export class BankingLedgerService {
  async logException(
    userId: number,
    err: LedgerBaseException,
    operation: string,
    accountNumber?: string | null,
    attemptedAmountCents?: number | null,
    isSimulation = false
  ) {
    try {
      const [inserted] = await db
        .insert(exceptionLogs)
        .values({
          userId,
          exceptionClass: err.exceptionClass,
          errorCode: err.errorCode,
          httpStatus: err.httpStatus,
          operation,
          accountNumber: accountNumber ?? null,
          attemptedAmountCents: attemptedAmountCents ?? null,
          message: err.message,
          detailsJson: JSON.stringify(err.toJSON()),
          isSimulation,
        })
        .returning();
      return inserted;
    } catch (dbErr) {
      console.error('Failed to persist exception audit log:', dbErr);
      return null;
    }
  }

  async bootstrapStarterAccountsIfEmpty(userId: number, displayName: string) {
    try {
      const existing = await db
        .select()
        .from(accounts)
        .where(eq(accounts.userId, userId))
        .limit(1);

      if (existing.length > 0) {
        return;
      }

      await db.transaction(async (tx) => {
        const recheck = await tx
          .select()
          .from(accounts)
          .where(eq(accounts.userId, userId))
          .limit(1);
        if (recheck.length > 0) return;

        const now = Date.now();
        const dayMs = 86_400_000;

        const [checking] = await tx
          .insert(accounts)
          .values({
            userId,
            accountNumber: generateAccountNumber('10'),
            title: `${displayName.split(' ')[0] || 'Primary'} Current Account`,
            accountType: 'checking',
            status: 'active',
            balanceCents: 14850000,
            dailyLimitCents: 50000000,
            currency: 'INR',
          })
          .returning();

        const [treasury] = await tx
          .insert(accounts)
          .values({
            userId,
            accountNumber: generateAccountNumber('20'),
            title: 'Reserve Savings Account',
            accountType: 'savings',
            status: 'active',
            balanceCents: 82400000,
            dailyLimitCents: 100000000,
            currency: 'INR',
          })
          .returning();

        const checkingEntries = [
          {
            daysAgo: 12,
            txType: 'deposit',
            amountCents: 12000000,
            balanceAfterCents: 12000000,
            category: 'Capital Injection',
            description: 'Opening business capital deposit (NEFT Ref: LXN90124)',
          },
          {
            daysAgo: 10,
            txType: 'withdrawal',
            amountCents: 1420000,
            balanceAfterCents: 10580000,
            category: 'Infrastructure',
            description: 'Cloud hosting & managed database settlement (IMPS)',
          },
          {
            daysAgo: 8,
            txType: 'deposit',
            amountCents: 8500000,
            balanceAfterCents: 19080000,
            category: 'Client Revenue',
            description: 'Client invoice #408 received via RTGS settlement',
          },
          {
            daysAgo: 6,
            txType: 'withdrawal',
            amountCents: 4800000,
            balanceAfterCents: 14280000,
            category: 'Payroll',
            description: 'Monthly team salaries & operations batch (NEFT)',
          },
          {
            daysAgo: 4,
            txType: 'withdrawal',
            amountCents: 930000,
            balanceAfterCents: 13350000,
            category: 'Compliance',
            description: 'GST filing & statutory compliance fee (UPI Ref: 61209481)',
          },
          {
            daysAgo: 2,
            txType: 'deposit',
            amountCents: 3400000,
            balanceAfterCents: 16750000,
            category: 'Client Revenue',
            description: 'Advisory retainer credit via IMPS transfer',
          },
          {
            daysAgo: 1,
            txType: 'withdrawal',
            amountCents: 1900000,
            balanceAfterCents: 14850000,
            category: 'Hardware',
            description: 'Office workstation & security keys purchase (UPI)',
          },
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
            status: 'posted',
            createdAt: new Date(now - item.daysAgo * dayMs),
          });
        }

        const treasuryEntries = [
          {
            daysAgo: 13,
            txType: 'deposit',
            amountCents: 75000000,
            balanceAfterCents: 75000000,
            category: 'Capital Injection',
            description: 'Initial reserve allocation via RTGS transfer',
          },
          {
            daysAgo: 5,
            txType: 'deposit',
            amountCents: 7400000,
            balanceAfterCents: 82400000,
            category: 'Treasury Yield',
            description: 'Quarterly savings interest & liquidity sweep',
          },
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
            status: 'posted',
            createdAt: new Date(now - item.daysAgo * dayMs),
          });
        }

        const sampleException = new InsufficientFundsError(
          checking.accountNumber,
          14850000,
          19500000
        );
        await tx.insert(exceptionLogs).values({
          userId,
          exceptionClass: sampleException.exceptionClass,
          errorCode: sampleException.errorCode,
          httpStatus: sampleException.httpStatus,
          operation: 'withdrawal',
          accountNumber: checking.accountNumber,
          attemptedAmountCents: 19500000,
          message: sampleException.message,
          detailsJson: JSON.stringify(sampleException.toJSON()),
          isSimulation: true,
          createdAt: new Date(now - 3 * dayMs),
        });
      });
    } catch (error) {
      console.error('Failed to bootstrap starter accounts:', error);
      throw new Error('Unable to initialize user ledger accounts.', {
        cause: error,
      });
    }
  }

  async listAccounts(userId: number) {
    try {
      return await db
        .select()
        .from(accounts)
        .where(eq(accounts.userId, userId))
        .orderBy(accounts.id);
    } catch (error) {
      console.error('Database query failed in listAccounts:', error);
      throw new Error('Unable to retrieve bank accounts.', { cause: error });
    }
  }

  async createAccount(
    userId: number,
    input: {
      title: string;
      accountType: string;
      initialDepositCents: number;
      dailyLimitCents: number;
    }
  ) {
    const cleanTitle = input.title.trim();
    if (!cleanTitle || cleanTitle.length < 2) {
      throw new InvalidAmountError(0, 'Account title must be at least 2 characters.');
    }

    const allowedTypes = ['checking', 'savings', 'treasury'];
    const accountType = allowedTypes.includes(input.accountType)
      ? input.accountType
      : 'checking';

    if (
      typeof input.initialDepositCents !== 'number' ||
      !Number.isFinite(input.initialDepositCents) ||
      !Number.isInteger(input.initialDepositCents) ||
      input.initialDepositCents < 0
    ) {
      throw new InvalidAmountError(
        Number.isFinite(input.initialDepositCents) ? input.initialDepositCents : 0,
        'Opening deposit cannot be negative.'
      );
    }

    if (
      typeof input.dailyLimitCents !== 'number' ||
      !Number.isFinite(input.dailyLimitCents) ||
      !Number.isInteger(input.dailyLimitCents) ||
      input.dailyLimitCents < 10000
    ) {
      throw new InvalidAmountError(
        Number.isFinite(input.dailyLimitCents) ? input.dailyLimitCents : 0,
        'Daily debit limit must be at least ₹100.00.'
      );
    }

    const prefix =
      accountType === 'treasury' ? '20' : accountType === 'savings' ? '30' : '10';

    try {
      return await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(accounts)
          .values({
            userId,
            accountNumber: generateAccountNumber(prefix),
            title: cleanTitle,
            accountType,
            status: 'active',
            balanceCents: input.initialDepositCents,
            dailyLimitCents: input.dailyLimitCents,
            currency: 'INR',
          })
          .returning();

        if (input.initialDepositCents > 0) {
          await tx.insert(transactions).values({
            referenceId: generateReferenceId(),
            userId,
            accountId: created.id,
            txType: 'deposit',
            amountCents: input.initialDepositCents,
            balanceAfterCents: input.initialDepositCents,
            category: 'Opening Deposit',
            description: `Initial funding for ${cleanTitle}`,
            status: 'posted',
          });
        }

        return created;
      });
    } catch (error) {
      if (error instanceof LedgerBaseException) throw error;
      console.error('Failed to create account:', error);
      throw new Error('Unable to open bank account.', { cause: error });
    }
  }

  private async getUsedTodayCents(
    tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
    accountId: number
  ): Promise<number> {
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);

    const todaysRows = await tx
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.accountId, accountId),
          gte(transactions.createdAt, startOfDay)
        )
      );

    return todaysRows
      .filter((r) => r.txType === 'withdrawal' || r.txType === 'transfer_out')
      .reduce((acc, r) => acc + Number(r.amountCents), 0);
  }

  async deposit(params: {
    userId: number;
    actorRole: string;
    accountId: number;
    amountCents: number;
    description: string;
    category: string;
    idempotencyKey?: string;
  }) {
    const amountCents = validateAmountCents(params.amountCents);
    const cleanKey = params.idempotencyKey?.trim() || undefined;

    try {
      return await db.transaction(async (tx) => {
        if (cleanKey) {
          const dup = await tx
            .select()
            .from(transactions)
            .where(eq(transactions.idempotencyKey, cleanKey))
            .limit(1);
          if (dup.length > 0) {
            throw new DuplicateTransactionError(cleanKey, dup[0].referenceId);
          }
        }

        const [account] = await tx
          .select()
          .from(accounts)
          .where(eq(accounts.id, params.accountId))
          .limit(1);

        if (!account) {
          throw new AccountNotFoundError(`Account #${params.accountId}`);
        }
        if (account.userId !== params.userId && params.actorRole !== 'admin') {
          throw new UnauthorizedAccountAccessError(
            account.accountNumber,
            params.actorRole
          );
        }
        if (account.status === 'frozen') {
          throw new AccountFrozenError(account.accountNumber, 'deposit');
        }
        if (account.status === 'closed') {
          throw new AccountClosedError(account.accountNumber);
        }

        const nextBalance = Number(account.balanceCents) + amountCents;
        const [updatedAccount] = await tx
          .update(accounts)
          .set({ balanceCents: nextBalance, updatedAt: new Date() })
          .where(eq(accounts.id, account.id))
          .returning();

        const [ledgerRow] = await tx
          .insert(transactions)
          .values({
            referenceId: generateReferenceId(),
            idempotencyKey: cleanKey ?? null,
            userId: account.userId,
            accountId: account.id,
            txType: 'deposit',
            amountCents,
            balanceAfterCents: nextBalance,
            category: params.category.trim() || 'Deposit',
            description: params.description.trim() || 'Cash / UPI / NEFT deposit',
            status: 'posted',
          })
          .returning();

        return { account: updatedAccount, transaction: ledgerRow };
      });
    } catch (error) {
      if (error instanceof LedgerBaseException) throw error;
      console.error('Deposit transaction failed:', error);
      throw new Error('Unable to process deposit.', { cause: error });
    }
  }

  async withdraw(params: {
    userId: number;
    actorRole: string;
    accountId: number;
    amountCents: number;
    description: string;
    category: string;
    idempotencyKey?: string;
  }) {
    const amountCents = validateAmountCents(params.amountCents);
    const cleanKey = params.idempotencyKey?.trim() || undefined;

    try {
      return await db.transaction(async (tx) => {
        if (cleanKey) {
          const dup = await tx
            .select()
            .from(transactions)
            .where(eq(transactions.idempotencyKey, cleanKey))
            .limit(1);
          if (dup.length > 0) {
            throw new DuplicateTransactionError(cleanKey, dup[0].referenceId);
          }
        }

        const [account] = await tx
          .select()
          .from(accounts)
          .where(eq(accounts.id, params.accountId))
          .limit(1);

        if (!account) {
          throw new AccountNotFoundError(`Account #${params.accountId}`);
        }
        if (account.userId !== params.userId && params.actorRole !== 'admin') {
          throw new UnauthorizedAccountAccessError(
            account.accountNumber,
            params.actorRole
          );
        }
        if (account.status === 'frozen') {
          throw new AccountFrozenError(account.accountNumber, 'withdrawal');
        }
        if (account.status === 'closed') {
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
        const [updatedAccount] = await tx
          .update(accounts)
          .set({ balanceCents: nextBalance, updatedAt: new Date() })
          .where(eq(accounts.id, account.id))
          .returning();

        const [ledgerRow] = await tx
          .insert(transactions)
          .values({
            referenceId: generateReferenceId(),
            idempotencyKey: cleanKey ?? null,
            userId: account.userId,
            accountId: account.id,
            txType: 'withdrawal',
            amountCents,
            balanceAfterCents: nextBalance,
            category: params.category.trim() || 'Disbursement',
            description: params.description.trim() || 'Account withdrawal',
            status: 'posted',
          })
          .returning();

        return { account: updatedAccount, transaction: ledgerRow };
      });
    } catch (error) {
      if (error instanceof LedgerBaseException) throw error;
      console.error('Withdrawal transaction failed:', error);
      throw new Error('Unable to process withdrawal.', { cause: error });
    }
  }

  async transfer(params: {
    userId: number;
    actorRole: string;
    fromAccountId: number;
    toAccountNumber: string;
    amountCents: number;
    description: string;
    idempotencyKey?: string;
  }) {
    const amountCents = validateAmountCents(params.amountCents);
    const cleanKey = params.idempotencyKey?.trim() || undefined;
    const targetNumber = params.toAccountNumber.trim().toUpperCase();

    try {
      return await db.transaction(async (tx) => {
        if (cleanKey) {
          const dup = await tx
            .select()
            .from(transactions)
            .where(eq(transactions.idempotencyKey, cleanKey))
            .limit(1);
          if (dup.length > 0) {
            throw new DuplicateTransactionError(cleanKey, dup[0].referenceId);
          }
        }

        const [source] = await tx
          .select()
          .from(accounts)
          .where(eq(accounts.id, params.fromAccountId))
          .limit(1);

        if (!source) {
          throw new AccountNotFoundError(`Account #${params.fromAccountId}`);
        }
        if (source.userId !== params.userId && params.actorRole !== 'admin') {
          throw new UnauthorizedAccountAccessError(
            source.accountNumber,
            params.actorRole
          );
        }

        const [dest] = await tx
          .select()
          .from(accounts)
          .where(eq(accounts.accountNumber, targetNumber))
          .limit(1);

        if (!dest) {
          throw new AccountNotFoundError(targetNumber || 'EMPTY_TARGET');
        }
        if (dest.userId !== params.userId && params.actorRole !== 'admin') {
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

        if (source.status === 'frozen') {
          throw new AccountFrozenError(source.accountNumber, 'outgoing transfer');
        }
        if (source.status === 'closed') {
          throw new AccountClosedError(source.accountNumber);
        }
        if (dest.status === 'frozen') {
          throw new AccountFrozenError(dest.accountNumber, 'incoming transfer');
        }
        if (dest.status === 'closed') {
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

        const [updatedSource] = await tx
          .update(accounts)
          .set({ balanceCents: nextSourceBalance, updatedAt: new Date() })
          .where(eq(accounts.id, source.id))
          .returning();

        const [updatedDest] = await tx
          .update(accounts)
          .set({ balanceCents: nextDestBalance, updatedAt: new Date() })
          .where(eq(accounts.id, dest.id))
          .returning();

        const note = params.description.trim() || `Internal transfer to ${dest.accountNumber}`;

        const [debitEntry] = await tx
          .insert(transactions)
          .values({
            referenceId: generateReferenceId(),
            idempotencyKey: cleanKey ?? null,
            userId: source.userId,
            accountId: source.id,
            counterpartyAccountId: dest.id,
            counterpartyAccountNumber: dest.accountNumber,
            txType: 'transfer_out',
            amountCents,
            balanceAfterCents: nextSourceBalance,
            category: 'Internal Transfer',
            description: note,
            status: 'posted',
          })
          .returning();

        const [creditEntry] = await tx
          .insert(transactions)
          .values({
            referenceId: generateReferenceId(),
            idempotencyKey: cleanKey ? `${cleanKey}-credit` : null,
            userId: dest.userId,
            accountId: dest.id,
            counterpartyAccountId: source.id,
            counterpartyAccountNumber: source.accountNumber,
            txType: 'transfer_in',
            amountCents,
            balanceAfterCents: nextDestBalance,
            category: 'Internal Transfer',
            description: `Transfer received from ${source.accountNumber}`,
            status: 'posted',
          })
          .returning();

        return {
          sourceAccount: updatedSource,
          destinationAccount: updatedDest,
          debitEntry,
          creditEntry,
        };
      });
    } catch (error) {
      if (error instanceof LedgerBaseException) throw error;
      console.error('Transfer transaction failed:', error);
      throw new Error('Unable to process fund transfer.', { cause: error });
    }
  }

  async updateAccountStatus(
    userId: number,
    actorRole: string,
    accountId: number,
    nextStatus: 'active' | 'frozen' | 'closed'
  ) {
    try {
      return await db.transaction(async (tx) => {
        const [account] = await tx
          .select()
          .from(accounts)
          .where(eq(accounts.id, accountId))
          .limit(1);

        if (!account) {
          throw new AccountNotFoundError(`Account #${accountId}`);
        }
        if (account.userId !== userId && actorRole !== 'admin') {
          throw new UnauthorizedAccountAccessError(account.accountNumber, actorRole);
        }
        if (account.status === 'closed') {
          throw new AccountClosedError(account.accountNumber);
        }
        if (nextStatus === 'closed' && Number(account.balanceCents) !== 0) {
          throw new AccountClosedError(
            account.accountNumber,
            `Cannot close ${account.accountNumber} while balance is ${formatInrFromPaise(Number(account.balanceCents))}. Transfer or withdraw funds to ₹0.00 first.`
          );
        }

        const [updated] = await tx
          .update(accounts)
          .set({ status: nextStatus, updatedAt: new Date() })
          .where(eq(accounts.id, account.id))
          .returning();
        return updated;
      });
    } catch (error) {
      if (error instanceof LedgerBaseException) throw error;
      console.error('Failed to update account status:', error);
      throw new Error('Unable to update account status.', { cause: error });
    }
  }

  async listTransactions(userId: number, accountId?: number) {
    try {
      const conditions = [eq(transactions.userId, userId)];
      if (accountId) {
        conditions.push(eq(transactions.accountId, accountId));
      }
      return await db
        .select()
        .from(transactions)
        .where(and(...conditions))
        .orderBy(desc(transactions.createdAt), desc(transactions.id))
        .limit(200);
    } catch (error) {
      console.error('Database query failed in listTransactions:', error);
      throw new Error('Unable to load ledger transactions.', { cause: error });
    }
  }

  async listExceptions(userId: number) {
    try {
      return await db
        .select()
        .from(exceptionLogs)
        .where(eq(exceptionLogs.userId, userId))
        .orderBy(desc(exceptionLogs.createdAt), desc(exceptionLogs.id))
        .limit(100);
    } catch (error) {
      console.error('Database query failed in listExceptions:', error);
      throw new Error('Unable to load exception audit logs.', { cause: error });
    }
  }

  async simulateException(
    userId: number,
    actorRole: string,
    scenario: string,
    accountId?: number
  ) {
    const userAccounts = await this.listAccounts(userId);
    const selectedAccount =
      userAccounts.find((a) => a.id === accountId) || userAccounts[0];
    const accNumber = selectedAccount?.accountNumber || 'LX-1000-0000';
    const balanceCents = Number(selectedAccount?.balanceCents ?? 2485000);
    const dailyLimitCents = Number(selectedAccount?.dailyLimitCents ?? 1500000);

    let thrown: LedgerBaseException;
    let operation = 'simulation';
    let attemptedAmountCents: number | null = null;

    switch (scenario) {
      case 'insufficient_funds':
        operation = 'withdrawal';
        attemptedAmountCents = balanceCents + 500000;
        thrown = new InsufficientFundsError(
          accNumber,
          balanceCents,
          attemptedAmountCents
        );
        break;
      case 'frozen_account':
        operation = 'transfer';
        attemptedAmountCents = 125000;
        thrown = new AccountFrozenError(accNumber, 'outgoing transfer');
        break;
      case 'daily_limit':
        operation = 'withdrawal';
        attemptedAmountCents = dailyLimitCents + 250000;
        thrown = new DailyLimitExceededError(
          accNumber,
          dailyLimitCents,
          dailyLimitCents - 50000,
          300000
        );
        break;
      case 'invalid_amount':
        operation = 'deposit';
        attemptedAmountCents = -25000;
        thrown = new InvalidAmountError(
          -25000,
          'Transaction amount (-₹250.00) must be strictly positive and finite.'
        );
        break;
      case 'same_account_transfer':
        operation = 'transfer';
        attemptedAmountCents = 50000;
        thrown = new SameAccountTransferError(accNumber);
        break;
      case 'duplicate_idempotency':
        operation = 'transfer';
        attemptedAmountCents = 150000;
        thrown = new DuplicateTransactionError(
          'idem-991a-48c2',
          'TX-20261203-A81F2C'
        );
        break;
      case 'account_not_found':
        operation = 'account_lookup';
        thrown = new AccountNotFoundError('LX-9999-0000');
        break;
      case 'unauthorized_access':
        operation = 'account_access';
        thrown = new UnauthorizedAccountAccessError('LX-8801-9942', actorRole);
        break;
      case 'closed_account':
        operation = 'account_close';
        attemptedAmountCents = balanceCents;
        thrown = new AccountClosedError(
          accNumber,
          `Cannot close ${accNumber} while balance is ${formatInrFromPaise(balanceCents)}.`
        );
        break;
      case 'currency_mismatch':
        operation = 'transfer';
        attemptedAmountCents = 100000;
        thrown = new CurrencyMismatchError('INR', 'EUR');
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
      logRow,
    };
  }

  async computeAnalytics(userId: number) {
    const [userAccounts, txRows, exRows] = await Promise.all([
      this.listAccounts(userId),
      this.listTransactions(userId),
      this.listExceptions(userId),
    ]);

    const totalBalanceCents = userAccounts.reduce(
      (sum, a) => sum + Number(a.balanceCents),
      0
    );

    const inflows = txRows.filter(
      (t) => t.txType === 'deposit' || t.txType === 'transfer_in'
    );
    const outflows = txRows.filter(
      (t) => t.txType === 'withdrawal' || t.txType === 'transfer_out'
    );

    const totalInflowCents = inflows.reduce((s, t) => s + Number(t.amountCents), 0);
    const totalOutflowCents = outflows.reduce((s, t) => s + Number(t.amountCents), 0);

    // Group by calendar date for time-series chart & rolling average (Pandas/NumPy equivalent)
    const dailyMap = new Map<
      string,
      { date: string; inflowCents: number; outflowCents: number; netCents: number }
    >();

    for (const tx of [...txRows].reverse()) {
      const dateStr = new Date(tx.createdAt).toISOString().slice(0, 10);
      const bucket = dailyMap.get(dateStr) || {
        date: dateStr,
        inflowCents: 0,
        outflowCents: 0,
        netCents: 0,
      };
      const amt = Number(tx.amountCents);
      if (tx.txType === 'deposit' || tx.txType === 'transfer_in') {
        bucket.inflowCents += amt;
        bucket.netCents += amt;
      } else {
        bucket.outflowCents += amt;
        bucket.netCents -= amt;
      }
      dailyMap.set(dateStr, bucket);
    }

    const sortedDays = Array.from(dailyMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    );

    const cashflowSeries = sortedDays.map((day, idx) => {
      const windowSlice = sortedDays.slice(Math.max(0, idx - 2), idx + 1);
      const rollingAvgNet =
        windowSlice.reduce((s, d) => s + d.netCents, 0) / windowSlice.length;
      return {
        date: day.date.slice(5),
        fullDate: day.date,
        inflow: Number((day.inflowCents / 100).toFixed(2)),
        outflow: Number((day.outflowCents / 100).toFixed(2)),
        netFlow: Number((day.netCents / 100).toFixed(2)),
        rollingAvg: Number((rollingAvgNet / 100).toFixed(2)),
      };
    });

    // Category aggregation
    const categoryTotals = new Map<string, number>();
    for (const tx of txRows) {
      const prev = categoryTotals.get(tx.category) || 0;
      categoryTotals.set(tx.category, prev + Number(tx.amountCents));
    }
    const categoryBreakdown = Array.from(categoryTotals.entries())
      .map(([category, cents]) => ({
        category,
        amount: Number((cents / 100).toFixed(2)),
      }))
      .sort((a, b) => b.amount - a.amount);

    // NumPy-style statistical distribution & Z-score outlier detection
    const amounts = txRows.map((t) => Number(t.amountCents) / 100);
    const n = amounts.length;
    const meanAmount = n > 0 ? amounts.reduce((a, b) => a + b, 0) / n : 0;
    const sortedAmounts = [...amounts].sort((a, b) => a - b);
    const medianAmount =
      n === 0
        ? 0
        : n % 2 === 1
          ? sortedAmounts[Math.floor(n / 2)]
          : (sortedAmounts[n / 2 - 1] + sortedAmounts[n / 2]) / 2;

    const variance =
      n > 1
        ? amounts.reduce((sum, x) => sum + (x - meanAmount) ** 2, 0) / (n - 1)
        : 0;
    const stdDevAmount = Math.sqrt(variance);

    const anomalies = txRows
      .map((tx) => {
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
          createdAt: tx.createdAt,
        };
      })
      .filter((item) => Math.abs(item.zScore) >= 1.4)
      .slice(0, 5);

    // Exception frequency distribution
    const exceptionCounts = new Map<string, number>();
    for (const ex of exRows) {
      exceptionCounts.set(
        ex.exceptionClass,
        (exceptionCounts.get(ex.exceptionClass) || 0) + 1
      );
    }
    const exceptionDistribution = Array.from(exceptionCounts.entries())
      .map(([exceptionClass, count]) => ({ exceptionClass, count }))
      .sort((a, b) => b.count - a.count);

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
        stdDevTransaction: Number(stdDevAmount.toFixed(2)),
      },
      cashflowSeries,
      categoryBreakdown,
      anomalies,
      exceptionDistribution,
    };
  }
}

export const ledgerService = new BankingLedgerService();
