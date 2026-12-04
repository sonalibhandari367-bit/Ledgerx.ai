export interface LedgerUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: string;
  createdAt: string;
}

export interface BankAccount {
  id: number;
  userId: number;
  accountNumber: string;
  title: string;
  accountType: 'checking' | 'savings' | 'treasury';
  status: 'active' | 'frozen' | 'closed';
  balanceCents: number;
  dailyLimitCents: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerTransaction {
  id: number;
  referenceId: string;
  idempotencyKey: string | null;
  userId: number;
  accountId: number;
  counterpartyAccountId: number | null;
  counterpartyAccountNumber: string | null;
  txType: 'deposit' | 'withdrawal' | 'transfer_out' | 'transfer_in';
  amountCents: number;
  balanceAfterCents: number;
  category: string;
  description: string;
  status: string;
  createdAt: string;
}

export interface SerializedException {
  exceptionClass: string;
  errorCode: string;
  httpStatus: number;
  category: string;
  hierarchyPath: string[];
  pythonEquivalent: string;
  message: string;
  remediation: string;
  recoverable: boolean;
  context: Record<string, string | number | boolean | null | undefined>;
  timestamp: string;
}

export interface ExceptionLogRow {
  id: number;
  userId: number;
  exceptionClass: string;
  errorCode: string;
  httpStatus: number;
  operation: string;
  accountNumber: string | null;
  attemptedAmountCents: number | null;
  message: string;
  detailsJson: string;
  isSimulation: boolean;
  createdAt: string;
}

export interface ExceptionCatalogItem {
  exceptionClass: string;
  errorCode: string;
  httpStatus: number;
  category: string;
  description: string;
}

export interface AnalyticsPayload {
  summary: {
    totalBalance: number;
    totalInflow: number;
    totalOutflow: number;
    netFlow: number;
    transactionCount: number;
    exceptionCount: number;
    meanTransaction: number;
    medianTransaction: number;
    stdDevTransaction: number;
  };
  cashflowSeries: Array<{
    date: string;
    fullDate: string;
    inflow: number;
    outflow: number;
    netFlow: number;
    rollingAvg: number;
  }>;
  categoryBreakdown: Array<{
    category: string;
    amount: number;
  }>;
  anomalies: Array<{
    id: number;
    referenceId: string;
    txType: string;
    category: string;
    description: string;
    amount: number;
    zScore: number;
    createdAt: string;
  }>;
  exceptionDistribution: Array<{
    exceptionClass: string;
    count: number;
  }>;
}

export function formatCurrencyCents(cents: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export function formatCurrencyInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export const formatCurrencyDollars = formatCurrencyInr;

export function formatCompactInr(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 10_000_000) {
    return `${sign}₹${(abs / 10_000_000).toFixed(1)}Cr`;
  }
  if (abs >= 100_000) {
    return `${sign}₹${(abs / 100_000).toFixed(1)}L`;
  }
  if (abs >= 1_000) {
    return `${sign}₹${(abs / 1_000).toFixed(0)}k`;
  }
  return `${sign}₹${abs.toFixed(0)}`;
}

export function splitCurrencyCents(cents: number): {
  sign: string;
  whole: string;
  fraction: string;
} {
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs / 100);
  const [whole, fraction] = formatted.split('.');
  return {
    sign: negative ? '-₹' : '₹',
    whole,
    fraction: `.${fraction ?? '00'}`,
  };
}

export function getDemoIfscCode(accountNumber: string): string {
  const digits = accountNumber.replace(/\D/g, '').slice(-4).padStart(4, '0');
  return `LXIN000${digits}`;
}

export function formatShortInDate(dateInput: string | Date): string {
  const d =
    typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)
      ? new Date(`${dateInput}T00:00:00`)
      : new Date(dateInput);
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

export interface FriendlyErrorInfo {
  title: string;
  message: string;
  tip: string;
}

export function getFriendlyExceptionCopy(
  exceptionClass: string,
  context?: Record<string, string | number | boolean | null | undefined>
): FriendlyErrorInfo {
  switch (exceptionClass) {
    case 'InsufficientFundsError': {
      const avail =
        typeof context?.availableBalanceCents === 'number'
          ? formatCurrencyCents(context.availableBalanceCents)
          : null;
      const req =
        typeof context?.requestedAmountCents === 'number'
          ? formatCurrencyCents(context.requestedAmountCents)
          : null;
      return {
        title: 'Not enough money',
        message:
          avail && req
            ? `Your available balance is ${avail}, which is not enough for ${req}.`
            : "You don't have enough money in your account for this transaction.",
        tip: 'Enter a smaller amount or add money to this account first.',
      };
    }
    case 'InvalidAmountError':
      return {
        title: 'Please check the amount',
        message: 'The transaction amount must be greater than ₹0.00.',
        tip: 'Enter a positive amount in rupees, such as ₹500.00.',
      };
    case 'AccountNotFoundError': {
      const target =
        typeof context?.requestedIdentifier === 'string'
          ? context.requestedIdentifier
          : null;
      return {
        title: "We couldn't find that account",
        message: target
          ? `No account matches "${target}".`
          : "We couldn't find this account. Please check the account number.",
        tip: 'Double-check the account number and try again.',
      };
    }
    case 'AccountFrozenError':
      return {
        title: 'This account is paused',
        message: 'This account is currently paused, so money cannot be moved right now.',
        tip: 'Resume the account from My Accounts before trying again.',
      };
    case 'AccountClosedError':
      return {
        title: 'Account cannot be changed',
        message:
          'This account is closed, or still has money inside before it can be closed.',
        tip: 'Transfer any remaining money out to ₹0.00 before closing an account.',
      };
    case 'DailyLimitExceededError': {
      const rem =
        typeof context?.remainingAllowanceCents === 'number'
          ? formatCurrencyCents(context.remainingAllowanceCents)
          : null;
      return {
        title: 'Daily limit reached',
        message: rem
          ? `This amount goes over your daily spending limit (remaining today: ${rem}).`
          : 'This transaction exceeds your allowed daily limit.',
        tip: 'Try a smaller amount today, or wait until your daily limit resets tomorrow.',
      };
    }
    case 'SameAccountTransferError':
      return {
        title: 'Choose a different destination',
        message: 'You cannot send money to the same account you are sending from.',
        tip: 'Select a different destination account number.',
      };
    case 'DuplicateTransactionError':
      return {
        title: 'Duplicate payment stopped',
        message: 'It looks like this exact payment was already processed.',
        tip: 'Check Transaction History first, or refresh the payment ID to send a new payment.',
      };
    case 'UnauthorizedAccountAccessError':
      return {
        title: "You don't have permission",
        message: "You don't have permission to access or move money from this account.",
        tip: 'Sign in with the account owner profile to continue.',
      };
    case 'CurrencyMismatchError':
      return {
        title: 'Different currencies selected',
        message: 'Both accounts must use the same currency to transfer directly.',
        tip: 'Choose two accounts that both use INR.',
      };
    default:
      return {
        title: "We couldn't complete your transaction",
        message:
          'Something went wrong while processing your payment. Please try again.',
        tip: 'Check your details and try again in a moment.',
      };
  }
}

export function getFriendlyAccountTypeLabel(
  accountType: BankAccount['accountType']
): string {
  switch (accountType) {
    case 'checking':
      return 'Current Account';
    case 'savings':
      return 'Savings Account';
    case 'treasury':
      return 'Reserve Current Account';
    default:
      return 'Bank Account';
  }
}

export function getFriendlyAccountStatusLabel(
  status: BankAccount['status']
): string {
  switch (status) {
    case 'active':
      return 'Active';
    case 'frozen':
      return 'Paused';
    case 'closed':
      return 'Closed';
    default:
      return status;
  }
}

export function getFriendlyTxTypeLabel(
  txType: LedgerTransaction['txType']
): string {
  switch (txType) {
    case 'deposit':
      return 'Money Added';
    case 'withdrawal':
      return 'Money Withdrawn';
    case 'transfer_in':
      return 'Transfer Received';
    case 'transfer_out':
      return 'Transfer Sent';
    default:
      return 'Payment';
  }
}
