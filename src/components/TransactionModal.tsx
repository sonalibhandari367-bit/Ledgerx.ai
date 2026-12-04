import axios from 'axios';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api.ts';
import type { BankAccount, SerializedException } from '../types/ledger.ts';
import {
  formatCurrencyCents,
  getDemoIfscCode,
  getFriendlyExceptionCopy,
} from '../types/ledger.ts';
import { ExceptionAlert } from './ExceptionAlert.tsx';

export type TransactionMode = 'deposit' | 'withdrawal' | 'transfer';

interface TransactionModalProps {
  open: boolean;
  initialMode?: TransactionMode;
  initialAccountId?: number;
  accounts: BankAccount[];
  onClose: () => void;
  onSuccess: (message: string) => Promise<void>;
  onExceptionLogged: () => Promise<void>;
}

interface FieldErrors {
  accountId?: string;
  toAccountNumber?: string;
  amount?: string;
  idempotencyKey?: string;
}

function makeIdempotencyKey() {
  return `idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

type SimulatedRail = 'UPI' | 'NEFT' | 'IMPS' | 'RTGS' | 'Cash';

function makeSimulatedRailNote(rail: SimulatedRail): string {
  const code = Math.random().toString(36).slice(2, 8).toUpperCase();
  if (rail === 'UPI') return `Simulated UPI Ref: LXU${code}`;
  if (rail === 'Cash') return 'Cash Desk (Simulated)';
  return `Simulated ${rail} Ref: LX${code}`;
}

function mapExceptionToFieldErrors(ex: SerializedException): FieldErrors {
  const friendly = getFriendlyExceptionCopy(ex.exceptionClass, ex.context);
  const combined = `${friendly.message} ${friendly.tip}`;

  switch (ex.exceptionClass) {
    case 'InvalidAmountError':
    case 'InsufficientFundsError':
    case 'DailyLimitExceededError':
      return { amount: combined };
    case 'AccountNotFoundError':
    case 'SameAccountTransferError':
      return { toAccountNumber: combined };
    case 'AccountFrozenError':
    case 'AccountClosedError':
    case 'CurrencyMismatchError':
    case 'UnauthorizedAccountAccessError':
      return { accountId: combined };
    case 'DuplicateTransactionError':
      return { idempotencyKey: combined };
    default:
      return {};
  }
}

export function TransactionModal({
  open,
  initialMode = 'deposit',
  initialAccountId,
  accounts,
  onClose,
  onSuccess,
  onExceptionLogged,
}: TransactionModalProps) {
  const [mode, setMode] = useState<TransactionMode>(initialMode);
  const [accountId, setAccountId] = useState<number>(
    initialAccountId || accounts[0]?.id || 0
  );
  const [toAccountNumber, setToAccountNumber] = useState<string>(
    accounts[1]?.accountNumber || accounts[0]?.accountNumber || ''
  );
  const [amountInr, setAmountInr] = useState<string>('500.00');
  const [paymentRail, setPaymentRail] = useState<SimulatedRail>('UPI');
  const [category, setCategory] = useState<string>('Operations');
  const [description, setDescription] = useState<string>('');
  const [idempotencyKey, setIdempotencyKey] = useState<string>(makeIdempotencyKey);
  const [lastUsedKey, setLastUsedKey] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [reviewingTransfer, setReviewingTransfer] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [caughtException, setCaughtException] =
    useState<SerializedException | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setCaughtException(null);
      setFieldErrors({});
      setReviewingTransfer(false);
      setShowAdvanced(false);
      setPaymentRail(initialMode === 'transfer' ? 'IMPS' : 'UPI');
      const firstId = initialAccountId || accounts[0]?.id || 0;
      setAccountId(firstId);
      const other = accounts.find((a) => a.id !== firstId) || accounts[0];
      setToAccountNumber(other?.accountNumber || '');
      setIdempotencyKey(makeIdempotencyKey());
    }
  }, [open, initialMode, initialAccountId, accounts]);

  if (!open) return null;

  const selectedAccount = accounts.find((a) => a.id === accountId) || accounts[0];
  const destAccount = accounts.find(
    (a) => a.accountNumber.toUpperCase() === toAccountNumber.trim().toUpperCase()
  );
  const numericAmount = Number(amountInr);
  const amountCents = Number.isFinite(numericAmount)
    ? Math.round(numericAmount * 100)
    : 0;

  const executeTransaction = async () => {
    setSubmitting(true);
    setCaughtException(null);
    setFieldErrors({});
    const railTag = makeSimulatedRailNote(paymentRail);
    const baseNote = description.trim();

    try {
      if (mode === 'deposit') {
        const res = await api.post('/transactions/deposit', {
          accountId,
          amountInr: numericAmount,
          category,
          description: baseNote
            ? `${baseNote} (${railTag})`
            : `Money added to account (${railTag})`,
          idempotencyKey: idempotencyKey.trim() || undefined,
        });
        setLastUsedKey(idempotencyKey.trim() || null);
        const ref = res.data?.transaction?.referenceId;
        await onSuccess(
          `Money added successfully! ${formatCurrencyCents(amountCents)} added${ref ? ` (Ref: ${ref})` : ''}.`
        );
      } else if (mode === 'withdrawal') {
        const res = await api.post('/transactions/withdraw', {
          accountId,
          amountInr: numericAmount,
          category,
          description: baseNote
            ? `${baseNote} (${railTag})`
            : `Money withdrawn from account (${railTag})`,
          idempotencyKey: idempotencyKey.trim() || undefined,
        });
        setLastUsedKey(idempotencyKey.trim() || null);
        const ref = res.data?.transaction?.referenceId;
        await onSuccess(
          `Withdrawal completed! ${formatCurrencyCents(amountCents)} withdrawn${ref ? ` (Ref: ${ref})` : ''}.`
        );
      } else {
        const res = await api.post('/transactions/transfer', {
          fromAccountId: accountId,
          toAccountNumber,
          amountInr: numericAmount,
          description: baseNote
            ? `${baseNote} (${railTag})`
            : `Transfer to ${toAccountNumber.trim()} (${railTag})`,
          idempotencyKey: idempotencyKey.trim() || undefined,
        });
        setLastUsedKey(idempotencyKey.trim() || null);
        const ref = res.data?.debitEntry?.referenceId;
        await onSuccess(
          `Your money has been transferred successfully! ${formatCurrencyCents(amountCents)} sent${ref ? ` (Ref: ${ref})` : ''}.`
        );
      }
      onClose();
    } catch (err) {
      setReviewingTransfer(false);
      if (axios.isAxiosError(err) && err.response?.data?.exception) {
        const ex = err.response.data.exception as SerializedException;
        setCaughtException(ex);
        setFieldErrors(mapExceptionToFieldErrors(ex));
        if (ex.exceptionClass === 'DuplicateTransactionError') {
          setShowAdvanced(true);
        }
        await onExceptionLogged();
      } else {
        setCaughtException({
          exceptionClass: 'TransactionFailedError',
          errorCode: 'ERR_TRANSPORT',
          httpStatus: 500,
          category: 'validation',
          hierarchyPath: ['Exception', 'TransactionFailedError'],
          pythonEquivalent: 'class TransactionFailedError(Exception)',
          message: 'Something went wrong while processing your transaction.',
          remediation: 'Please try again.',
          recoverable: true,
          context: {},
          timestamp: new Date().toISOString(),
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const localErrors: FieldErrors = {};
    if (amountInr.trim() === '' || !Number.isFinite(numericAmount)) {
      localErrors.amount = 'Enter a valid INR amount (for example, 500.00).';
    }
    if (mode === 'transfer' && !reviewingTransfer && !toAccountNumber.trim()) {
      localErrors.toAccountNumber = 'Enter the destination account number.';
    }
    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      return;
    }

    if (mode === 'transfer' && !reviewingTransfer) {
      setCaughtException(null);
      setFieldErrors({});
      setReviewingTransfer(true);
      return;
    }
    await executeTransaction();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/60 p-4 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tx-modal-title"
        className="w-full max-w-xl rounded-xl border border-[#E5E7EB] bg-white shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-6 py-4 shrink-0">
          <div>
            <h2
              id="tx-modal-title"
              className="text-lg font-semibold text-[#172033]"
            >
              {mode === 'deposit'
                ? 'Add Money'
                : mode === 'withdrawal'
                  ? 'Withdraw Money'
                  : reviewingTransfer
                    ? 'Review Your Transfer'
                    : 'Send Money'}
            </h2>
            <p className="text-xs text-[#667085]">
              {mode === 'deposit'
                ? 'Add funds directly into one of your accounts.'
                : mode === 'withdrawal'
                  ? 'Take money out of an active account.'
                  : reviewingTransfer
                    ? 'Double-check the details below before sending your money.'
                    : 'Move money safely between accounts.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-[#667085] hover:bg-[#F5F7FB] hover:text-[#172033] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} noValidate className="p-6 space-y-5 overflow-y-auto">
          {!reviewingTransfer && (
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#F5F7FB] p-1 border border-[#E5E7EB]">
              {(
                [
                  { id: 'deposit', label: 'Add Money', Icon: ArrowDownLeft },
                  { id: 'withdrawal', label: 'Withdraw', Icon: ArrowUpRight },
                  { id: 'transfer', label: 'Send Money', Icon: ArrowLeftRight },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setMode(id);
                    setCaughtException(null);
                    setFieldErrors({});
                    setReviewingTransfer(false);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    mode === id
                      ? 'bg-white text-[#172033] shadow-xs'
                      : 'text-[#667085] hover:text-[#172033]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}

          {caughtException && (
            <ExceptionAlert
              exception={caughtException}
              onDismiss={() => setCaughtException(null)}
            />
          )}

          {reviewingTransfer && mode === 'transfer' ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F5F7FB] p-4 space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-[#667085]">From Account</span>
                  <span className="font-medium text-[#172033]">
                    {selectedAccount?.title} ({selectedAccount?.accountNumber})
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-[#667085]">To Account</span>
                  <span className="font-medium text-[#172033] text-right">
                    {destAccount
                      ? `${destAccount.title} (${destAccount.accountNumber})`
                      : toAccountNumber}
                    {destAccount && (
                      <span className="block text-[11px] text-[#667085] tabular-nums">
                        Demo IFSC: {getDemoIfscCode(destAccount.accountNumber)}
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-[#667085]">Payment Method (Simulated)</span>
                  <span className="text-xs font-medium text-[#172033]">
                    {paymentRail}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm border-t border-[#E5E7EB] pt-3">
                  <span className="text-[#667085]">Amount to Send (INR)</span>
                  <span className="text-lg font-bold tabular-nums text-[#2563EB]">
                    {formatCurrencyCents(amountCents)}
                  </span>
                </div>
                {selectedAccount && (
                  <div className="flex items-center justify-between text-xs text-[#667085]">
                    <span>Available balance now</span>
                    <span className="tabular-nums">
                      {formatCurrencyCents(selectedAccount.balanceCents)}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-[#E5E7EB] pt-4">
                <button
                  type="button"
                  onClick={() => setReviewingTransfer(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-sm font-medium text-[#172033] hover:bg-[#F5F7FB] cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Edit Details</span>
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#2563EB] px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Processing your payment...' : 'Confirm and Send'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="tx-source-account"
                    className="block text-xs font-medium text-[#172033] mb-1.5"
                  >
                    {mode === 'deposit'
                      ? 'Which account should receive the money?'
                      : mode === 'withdrawal'
                        ? 'Which account would you like to withdraw from?'
                        : 'From Account'}
                  </label>
                  <select
                    id="tx-source-account"
                    value={accountId}
                    onChange={(e) => {
                      setAccountId(Number(e.target.value));
                      setFieldErrors((prev) => ({ ...prev, accountId: undefined }));
                    }}
                    aria-invalid={Boolean(fieldErrors.accountId)}
                    aria-describedby={
                      fieldErrors.accountId ? 'tx-source-account-error' : undefined
                    }
                    className={`w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-[#172033] focus:outline-none ${
                      fieldErrors.accountId
                        ? 'border-[#DC2626] focus:border-[#DC2626]'
                        : 'border-[#E5E7EB] focus:border-[#2563EB]'
                    }`}
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.title} ({acc.accountNumber})
                        {acc.status === 'frozen' ? ' — Paused' : ''}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.accountId && (
                    <p
                      id="tx-source-account-error"
                      className="mt-1.5 flex items-start gap-1.5 text-xs text-[#DC2626]"
                    >
                      <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                      <span>{fieldErrors.accountId}</span>
                    </p>
                  )}
                  {selectedAccount && (
                    <div className="mt-2 flex items-center justify-between rounded-lg bg-[#F5F7FB] px-3 py-2 text-xs text-[#667085]">
                      <span>Available balance</span>
                      <span className="font-semibold tabular-nums text-[#172033]">
                        {formatCurrencyCents(selectedAccount.balanceCents)}
                      </span>
                    </div>
                  )}
                </div>

                {mode === 'transfer' && (
                  <div>
                    <label
                      htmlFor="tx-dest-account"
                      className="block text-xs font-medium text-[#172033] mb-1.5"
                    >
                      To Account (Account Number)
                    </label>
                    <input
                      id="tx-dest-account"
                      type="text"
                      value={toAccountNumber}
                      onChange={(e) => {
                        setToAccountNumber(e.target.value);
                        setFieldErrors((prev) => ({
                          ...prev,
                          toAccountNumber: undefined,
                        }));
                      }}
                      placeholder="LX-20XX-XXXX"
                      aria-invalid={Boolean(fieldErrors.toAccountNumber)}
                      aria-describedby={
                        fieldErrors.toAccountNumber
                          ? 'tx-dest-account-error'
                          : undefined
                      }
                      className={`w-full rounded-lg border px-3.5 py-2.5 text-sm text-[#172033] tabular-nums focus:outline-none ${
                        fieldErrors.toAccountNumber
                          ? 'border-[#DC2626] focus:border-[#DC2626]'
                          : 'border-[#E5E7EB] focus:border-[#2563EB]'
                      }`}
                      list="ledgerx-account-numbers"
                    />
                    {fieldErrors.toAccountNumber && (
                      <p
                        id="tx-dest-account-error"
                        className="mt-1.5 flex items-start gap-1.5 text-xs text-[#DC2626]"
                      >
                        <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                        <span>{fieldErrors.toAccountNumber}</span>
                      </p>
                    )}
                    <datalist id="ledgerx-account-numbers">
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.accountNumber}>
                          {acc.title}
                        </option>
                      ))}
                    </datalist>
                  </div>
                )}

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="tx-amount"
                      className="block text-xs font-medium text-[#172033] mb-1.5"
                    >
                      {mode === 'deposit'
                        ? 'Amount to add (₹ / INR)'
                        : mode === 'withdrawal'
                          ? 'Amount to withdraw (₹ / INR)'
                          : 'Amount to send (₹ / INR)'}
                    </label>
                    <input
                      id="tx-amount"
                      type="number"
                      step="0.01"
                      value={amountInr}
                      onChange={(e) => {
                        setAmountInr(e.target.value);
                        setFieldErrors((prev) => ({ ...prev, amount: undefined }));
                      }}
                      aria-invalid={Boolean(fieldErrors.amount)}
                      aria-describedby={
                        fieldErrors.amount ? 'tx-amount-error' : undefined
                      }
                      className={`w-full rounded-lg border px-3.5 py-2.5 text-sm tabular-nums text-[#172033] focus:outline-none ${
                        fieldErrors.amount
                          ? 'border-[#DC2626] focus:border-[#DC2626]'
                          : 'border-[#E5E7EB] focus:border-[#2563EB]'
                      }`}
                      required
                    />
                    {fieldErrors.amount && (
                      <p
                        id="tx-amount-error"
                        className="mt-1.5 flex items-start gap-1.5 text-xs text-[#DC2626]"
                      >
                        <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                        <span>{fieldErrors.amount}</span>
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="tx-rail"
                      className="block text-xs font-medium text-[#172033] mb-1.5"
                    >
                      Payment method (simulated)
                    </label>
                    <select
                      id="tx-rail"
                      value={paymentRail}
                      onChange={(e) =>
                        setPaymentRail(e.target.value as SimulatedRail)
                      }
                      className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-sm text-[#172033] focus:border-[#2563EB] focus:outline-none"
                    >
                      <option value="UPI">UPI (Simulated)</option>
                      <option value="IMPS">IMPS (Simulated)</option>
                      <option value="NEFT">NEFT (Simulated)</option>
                      <option value="RTGS">RTGS (Simulated)</option>
                      {mode !== 'transfer' && (
                        <option value="Cash">Cash Desk (Simulated)</option>
                      )}
                    </select>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="tx-category"
                      className="block text-xs font-medium text-[#172033] mb-1.5"
                    >
                      What is this for?
                    </label>
                    <select
                      id="tx-category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      disabled={mode === 'transfer'}
                      className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-sm text-[#172033] focus:border-[#2563EB] focus:outline-none disabled:bg-[#F5F7FB] disabled:text-[#667085]"
                    >
                      <option value="Operations">Everyday Expenses</option>
                      <option value="Client Revenue">Income &amp; Sales</option>
                      <option value="Payroll">Team &amp; Payroll</option>
                      <option value="Infrastructure">Bills &amp; Services</option>
                      <option value="Compliance">Taxes &amp; GST Fees</option>
                      <option value="Treasury Yield">Savings &amp; Interest</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="tx-description"
                      className="block text-xs font-medium text-[#172033] mb-1.5"
                    >
                      Add a note (optional)
                    </label>
                    <input
                      id="tx-description"
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="e.g., Monthly rent or savings transfer"
                      className="w-full rounded-lg border border-[#E5E7EB] px-3.5 py-2.5 text-sm text-[#172033] focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Quiet collapsible advanced section */}
              <div className="border-t border-[#E5E7EB] pt-3">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#667085] hover:text-[#172033] cursor-pointer"
                >
                  <span>Advanced options &amp; safety test shortcuts</span>
                  {showAdvanced ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>

                {showAdvanced && (
                  <div className="mt-3 space-y-3 rounded-xl border border-[#E5E7EB] bg-[#F5F7FB] p-4">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label
                          htmlFor="tx-idempotency"
                          className="text-xs font-medium text-[#172033]"
                        >
                          Duplicate-payment protection ID
                        </label>
                        <div className="flex items-center gap-3 text-xs">
                          {lastUsedKey && (
                            <button
                              type="button"
                              onClick={() => {
                                setIdempotencyKey(lastUsedKey);
                                setFieldErrors((prev) => ({
                                  ...prev,
                                  idempotencyKey: undefined,
                                }));
                              }}
                              className="text-[#2563EB] hover:text-blue-800 font-medium cursor-pointer"
                            >
                              Test duplicate payment
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setIdempotencyKey(makeIdempotencyKey());
                              setFieldErrors((prev) => ({
                                ...prev,
                                idempotencyKey: undefined,
                              }));
                            }}
                            className="inline-flex items-center gap-1 text-[#2563EB] hover:text-blue-800 font-medium cursor-pointer"
                          >
                            <RefreshCw className="h-3 w-3" />
                            <span>New ID</span>
                          </button>
                        </div>
                      </div>
                      <input
                        id="tx-idempotency"
                        type="text"
                        value={idempotencyKey}
                        onChange={(e) => {
                          setIdempotencyKey(e.target.value);
                          setFieldErrors((prev) => ({
                            ...prev,
                            idempotencyKey: undefined,
                          }));
                        }}
                        aria-invalid={Boolean(fieldErrors.idempotencyKey)}
                        aria-describedby={
                          fieldErrors.idempotencyKey
                            ? 'tx-idempotency-error'
                            : undefined
                        }
                        className={`w-full rounded-lg border bg-white px-3 py-1.5 text-xs text-[#667085] tabular-nums focus:outline-none ${
                          fieldErrors.idempotencyKey
                            ? 'border-[#DC2626] focus:border-[#DC2626]'
                            : 'border-[#E5E7EB] focus:border-[#2563EB]'
                        }`}
                      />
                      {fieldErrors.idempotencyKey && (
                        <p
                          id="tx-idempotency-error"
                          className="mt-1.5 flex items-start gap-1.5 text-xs text-[#DC2626]"
                        >
                          <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                          <span>{fieldErrors.idempotencyKey}</span>
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-[#667085]">Try a safety error:</span>
                      <button
                        type="button"
                        onClick={() => setAmountInr('-100.00')}
                        className="text-[#172033] hover:text-[#2563EB] underline underline-offset-2 cursor-pointer"
                      >
                        Negative amount (-₹100.00)
                      </button>
                      {mode !== 'deposit' && selectedAccount && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setAmountInr(
                                (
                                  (selectedAccount.balanceCents + 500000) /
                                  100
                                ).toFixed(2)
                              )
                            }
                            className="text-[#172033] hover:text-[#2563EB] underline underline-offset-2 cursor-pointer"
                          >
                            Not enough money
                          </button>
                        </>
                      )}
                      {mode === 'transfer' && selectedAccount && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setToAccountNumber(selectedAccount.accountNumber)
                            }
                            className="text-[#172033] hover:text-[#2563EB] underline underline-offset-2 cursor-pointer"
                          >
                            Same account
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-[#E5E7EB] pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-sm font-medium text-[#172033] hover:bg-[#F5F7FB] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || accounts.length === 0}
                  className="rounded-lg bg-[#2563EB] px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {submitting
                    ? 'Processing your payment...'
                    : mode === 'deposit'
                      ? 'Add Money'
                      : mode === 'withdrawal'
                        ? 'Withdraw Money'
                        : 'Review Transfer'}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
