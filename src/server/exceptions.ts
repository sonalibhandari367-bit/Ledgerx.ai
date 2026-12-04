export interface ExceptionContext {
  [key: string]: string | number | boolean | null | undefined;
}

export interface SerializedLedgerException {
  exceptionClass: string;
  errorCode: string;
  httpStatus: number;
  category: 'validation' | 'balance' | 'account_state' | 'security' | 'idempotency';
  hierarchyPath: string[];
  pythonEquivalent: string;
  message: string;
  remediation: string;
  recoverable: boolean;
  context: ExceptionContext;
  timestamp: string;
}

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatInrFromPaise(paise: number): string {
  return INR_FORMATTER.format(paise / 100);
}

export abstract class LedgerBaseException extends Error {
  public readonly exceptionClass: string;
  public readonly errorCode: string;
  public readonly httpStatus: number;
  public readonly category: SerializedLedgerException['category'];
  public readonly remediation: string;
  public readonly recoverable: boolean;
  public readonly pythonEquivalent: string;
  public readonly context: ExceptionContext;
  public readonly timestamp: string;

  constructor(params: {
    exceptionClass: string;
    errorCode: string;
    httpStatus: number;
    category: SerializedLedgerException['category'];
    message: string;
    remediation: string;
    recoverable: boolean;
    pythonEquivalent: string;
    context?: ExceptionContext;
  }) {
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
    this.timestamp = new Date().toISOString();
    Object.setPrototypeOf(this, new.target.prototype);
  }

  public getHierarchyPath(): string[] {
    return ['Exception', 'LedgerBaseException', this.exceptionClass];
  }

  public toJSON(): SerializedLedgerException {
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
      timestamp: this.timestamp,
    };
  }
}

export class InvalidAmountError extends LedgerBaseException {
  constructor(attemptedAmountCents: number, reason?: string) {
    super({
      exceptionClass: 'InvalidAmountError',
      errorCode: 'ERR_INVALID_AMOUNT',
      httpStatus: 400,
      category: 'validation',
      message:
        reason ||
        `Transaction amount (${formatInrFromPaise(attemptedAmountCents)}) must be strictly positive and finite.`,
      remediation:
        'Provide a positive monetary amount greater than ₹0.00 with at most two decimal places.',
      recoverable: true,
      pythonEquivalent: 'class InvalidAmountError(LedgerBaseException)',
      context: {
        attemptedAmountCents,
        minimumAllowedCents: 1,
      },
    });
  }
}

export class InsufficientFundsError extends LedgerBaseException {
  constructor(
    accountNumber: string,
    availableBalanceCents: number,
    requestedAmountCents: number
  ) {
    const shortfallCents = Math.max(0, requestedAmountCents - availableBalanceCents);
    super({
      exceptionClass: 'InsufficientFundsError',
      errorCode: 'ERR_INSUFFICIENT_FUNDS',
      httpStatus: 422,
      category: 'balance',
      message: `Insufficient funds in ${accountNumber}: available ${formatInrFromPaise(availableBalanceCents)}, requested ${formatInrFromPaise(requestedAmountCents)}.`,
      remediation:
        'Reduce the withdrawal/transfer amount or deposit additional funds before retrying.',
      recoverable: true,
      pythonEquivalent: 'class InsufficientFundsError(LedgerBaseException)',
      context: {
        accountNumber,
        availableBalanceCents,
        requestedAmountCents,
        shortfallCents,
      },
    });
  }
}

export class AccountFrozenError extends LedgerBaseException {
  constructor(accountNumber: string, operation: string) {
    super({
      exceptionClass: 'AccountFrozenError',
      errorCode: 'ERR_ACCOUNT_FROZEN',
      httpStatus: 423,
      category: 'account_state',
      message: `Account ${accountNumber} is currently frozen and cannot process ${operation} operations.`,
      remediation:
        'Unfreeze the account from Account Controls after verifying compliance status.',
      recoverable: true,
      pythonEquivalent: 'class AccountFrozenError(LedgerBaseException)',
      context: {
        accountNumber,
        blockedOperation: operation,
        accountStatus: 'frozen',
      },
    });
  }
}

export class AccountClosedError extends LedgerBaseException {
  constructor(accountNumber: string, reason?: string) {
    super({
      exceptionClass: 'AccountClosedError',
      errorCode: 'ERR_ACCOUNT_CLOSED',
      httpStatus: 410,
      category: 'account_state',
      message:
        reason ||
        `Account ${accountNumber} is permanently closed and immutable in the ledger.`,
      remediation:
        'Ensure balance is ₹0.00 before closing, or open a new active account for future transactions.',
      recoverable: false,
      pythonEquivalent: 'class AccountClosedError(LedgerBaseException)',
      context: {
        accountNumber,
        accountStatus: 'closed',
      },
    });
  }
}

export class DailyLimitExceededError extends LedgerBaseException {
  constructor(
    accountNumber: string,
    dailyLimitCents: number,
    usedTodayCents: number,
    attemptedAmountCents: number
  ) {
    const remainingCents = Math.max(0, dailyLimitCents - usedTodayCents);
    super({
      exceptionClass: 'DailyLimitExceededError',
      errorCode: 'ERR_DAILY_LIMIT_EXCEEDED',
      httpStatus: 429,
      category: 'balance',
      message: `Daily debit limit (${formatInrFromPaise(dailyLimitCents)}) exceeded on ${accountNumber}. Remaining allowance today: ${formatInrFromPaise(remainingCents)}.`,
      remediation:
        'Split the disbursement across business days or request a higher daily debit cap.',
      recoverable: true,
      pythonEquivalent: 'class DailyLimitExceededError(LedgerBaseException)',
      context: {
        accountNumber,
        dailyLimitCents,
        usedTodayCents,
        attemptedAmountCents,
        remainingAllowanceCents: remainingCents,
      },
    });
  }
}

export class SameAccountTransferError extends LedgerBaseException {
  constructor(accountNumber: string) {
    super({
      exceptionClass: 'SameAccountTransferError',
      errorCode: 'ERR_SAME_ACCOUNT_TRANSFER',
      httpStatus: 400,
      category: 'validation',
      message: `Cannot initiate an internal transfer where source and destination are both ${accountNumber}.`,
      remediation: 'Select a distinct destination account number.',
      recoverable: true,
      pythonEquivalent: 'class SameAccountTransferError(LedgerBaseException)',
      context: {
        sourceAccountNumber: accountNumber,
        destinationAccountNumber: accountNumber,
      },
    });
  }
}

export class DuplicateTransactionError extends LedgerBaseException {
  constructor(idempotencyKey: string, existingReferenceId: string) {
    super({
      exceptionClass: 'DuplicateTransactionError',
      errorCode: 'ERR_DUPLICATE_TRANSACTION',
      httpStatus: 409,
      category: 'idempotency',
      message: `Duplicate transaction rejected for idempotency key "${idempotencyKey}" (already posted as ${existingReferenceId}).`,
      remediation:
        'Use the previously returned transaction reference or generate a fresh idempotency key for a new transfer.',
      recoverable: true,
      pythonEquivalent: 'class DuplicateTransactionError(LedgerBaseException)',
      context: {
        idempotencyKey,
        existingReferenceId,
      },
    });
  }
}

export class AccountNotFoundError extends LedgerBaseException {
  constructor(identifier: string) {
    super({
      exceptionClass: 'AccountNotFoundError',
      errorCode: 'ERR_ACCOUNT_NOT_FOUND',
      httpStatus: 404,
      category: 'account_state',
      message: `No ledger account found matching identifier "${identifier}".`,
      remediation: 'Verify the target account number (LX-XXXX-XXXX) and try again.',
      recoverable: true,
      pythonEquivalent: 'class AccountNotFoundError(LedgerBaseException)',
      context: {
        requestedIdentifier: identifier,
      },
    });
  }
}

export class UnauthorizedAccountAccessError extends LedgerBaseException {
  constructor(accountNumber: string, actorRole: string) {
    super({
      exceptionClass: 'UnauthorizedAccountAccessError',
      errorCode: 'ERR_UNAUTHORIZED_ACCOUNT_ACCESS',
      httpStatus: 403,
      category: 'security',
      message: `Access denied to account ${accountNumber} for role "${actorRole}". Ownership or elevated compliance privileges required.`,
      remediation:
        'Verify account ownership or authenticate with an authorized institutional custodian account.',
      recoverable: false,
      pythonEquivalent: 'class UnauthorizedAccountAccessError(LedgerBaseException)',
      context: {
        accountNumber,
        actorRole,
      },
    });
  }
}

export class CurrencyMismatchError extends LedgerBaseException {
  constructor(sourceCurrency: string, destinationCurrency: string) {
    super({
      exceptionClass: 'CurrencyMismatchError',
      errorCode: 'ERR_CURRENCY_MISMATCH',
      httpStatus: 422,
      category: 'validation',
      message: `Cross-currency ledger settlement (${sourceCurrency} -> ${destinationCurrency}) requires FX conversion desk routing.`,
      remediation: 'Transfer between accounts denominated in the same currency.',
      recoverable: true,
      pythonEquivalent: 'class CurrencyMismatchError(LedgerBaseException)',
      context: {
        sourceCurrency,
        destinationCurrency,
      },
    });
  }
}

export const EXCEPTION_CATALOG = [
  {
    exceptionClass: 'InsufficientFundsError',
    errorCode: 'ERR_INSUFFICIENT_FUNDS',
    httpStatus: 422,
    category: 'balance',
    description: 'Raised when a debit or transfer exceeds the posted available balance.',
  },
  {
    exceptionClass: 'AccountFrozenError',
    errorCode: 'ERR_ACCOUNT_FROZEN',
    httpStatus: 423,
    category: 'account_state',
    description: 'Raised when any mutation is attempted on an administratively frozen account.',
  },
  {
    exceptionClass: 'DailyLimitExceededError',
    errorCode: 'ERR_DAILY_LIMIT_EXCEEDED',
    httpStatus: 429,
    category: 'balance',
    description: 'Raised when cumulative 24-hour debits breach the account daily cap.',
  },
  {
    exceptionClass: 'InvalidAmountError',
    errorCode: 'ERR_INVALID_AMOUNT',
    httpStatus: 400,
    category: 'validation',
    description: 'Raised on zero, negative, NaN, or non-integer-paise monetary inputs.',
  },
  {
    exceptionClass: 'SameAccountTransferError',
    errorCode: 'ERR_SAME_ACCOUNT_TRANSFER',
    httpStatus: 400,
    category: 'validation',
    description: 'Raised when source and destination account numbers are identical.',
  },
  {
    exceptionClass: 'DuplicateTransactionError',
    errorCode: 'ERR_DUPLICATE_TRANSACTION',
    httpStatus: 409,
    category: 'idempotency',
    description: 'Raised when an idempotency key collides with an already posted transaction.',
  },
  {
    exceptionClass: 'AccountNotFoundError',
    errorCode: 'ERR_ACCOUNT_NOT_FOUND',
    httpStatus: 404,
    category: 'account_state',
    description: 'Raised when a requested account ID or LX number does not exist.',
  },
  {
    exceptionClass: 'UnauthorizedAccountAccessError',
    errorCode: 'ERR_UNAUTHORIZED_ACCOUNT_ACCESS',
    httpStatus: 403,
    category: 'security',
    description: 'Raised on RBAC or ownership violations across isolated user ledgers.',
  },
  {
    exceptionClass: 'AccountClosedError',
    errorCode: 'ERR_ACCOUNT_CLOSED',
    httpStatus: 410,
    category: 'account_state',
    description: 'Raised when mutating a closed account or closing an account with positive funds.',
  },
  {
    exceptionClass: 'CurrencyMismatchError',
    errorCode: 'ERR_CURRENCY_MISMATCH',
    httpStatus: 422,
    category: 'validation',
    description: 'Raised when attempting direct settlement across differing currencies.',
  },
] as const;
