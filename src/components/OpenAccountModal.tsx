import axios from 'axios';
import { AlertCircle, X } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api.ts';
import {
  getFriendlyExceptionCopy,
  type SerializedException,
} from '../types/ledger.ts';
import { ExceptionAlert } from './ExceptionAlert.tsx';

interface OpenAccountModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (message: string) => Promise<void>;
}

interface AccountFieldErrors {
  title?: string;
  initialDepositInr?: string;
  dailyLimitInr?: string;
}

export function OpenAccountModal({
  open,
  onClose,
  onCreated,
}: OpenAccountModalProps) {
  const [title, setTitle] = useState('');
  const [accountType, setAccountType] = useState<
    'checking' | 'savings' | 'treasury'
  >('checking');
  const [initialDepositInr, setInitialDepositInr] = useState('10000.00');
  const [dailyLimitInr, setDailyLimitInr] = useState('100000.00');
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<AccountFieldErrors>({});
  const [caughtException, setCaughtException] =
    useState<SerializedException | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const localErrors: AccountFieldErrors = {};
    if (!title.trim()) {
      localErrors.title = 'Enter a name for this account.';
    }
    const depositNum = Number(initialDepositInr);
    const limitNum = Number(dailyLimitInr);
    if (initialDepositInr.trim() === '' || !Number.isFinite(depositNum)) {
      localErrors.initialDepositInr = 'Enter a valid starting amount in INR.';
    }
    if (dailyLimitInr.trim() === '' || !Number.isFinite(limitNum)) {
      localErrors.dailyLimitInr = 'Enter a valid daily spending limit in INR.';
    }
    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      return;
    }

    setSubmitting(true);
    setCaughtException(null);
    setFieldErrors({});

    try {
      const res = await api.post('/accounts', {
        title,
        accountType,
        initialDepositInr: depositNum,
        dailyLimitInr: limitNum,
      });
      const acc = res.data.account;
      setTitle('');
      await onCreated(`Your account is ready! (${acc.title} · ${acc.accountNumber})`);
      onClose();
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.data?.exception) {
        const ex = err.response.data.exception as SerializedException;
        setCaughtException(ex);
        const friendly = getFriendlyExceptionCopy(ex.exceptionClass, ex.context);
        if (ex.message.toLowerCase().includes('limit')) {
          setFieldErrors({ dailyLimitInr: ex.message });
        } else if (ex.exceptionClass === 'InvalidAmountError') {
          setFieldErrors({
            initialDepositInr: `${friendly.message} ${friendly.tip}`,
          });
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/60 p-4 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="open-account-title"
        className="w-full max-w-md rounded-xl border border-[#E5E7EB] bg-white shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-6 py-4">
          <div>
            <h2
              id="open-account-title"
              className="text-lg font-semibold text-[#172033]"
            >
              Open a New Account
            </h2>
            <p className="text-xs text-[#667085]">
              Set up a separate account to organize and protect your money.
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

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4">
          {caughtException && (
            <ExceptionAlert
              exception={caughtException}
              onDismiss={() => setCaughtException(null)}
            />
          )}

          <div>
            <label
              htmlFor="acc-title"
              className="block text-xs font-medium text-[#172033] mb-1.5"
            >
              Account name
            </label>
            <input
              id="acc-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setFieldErrors((prev) => ({ ...prev, title: undefined }));
              }}
              placeholder="e.g., Household Savings or Team Payroll"
              aria-invalid={Boolean(fieldErrors.title)}
              aria-describedby={fieldErrors.title ? 'acc-title-error' : undefined}
              className={`w-full rounded-lg border px-3.5 py-2.5 text-sm text-[#172033] focus:outline-none ${
                fieldErrors.title
                  ? 'border-[#DC2626] focus:border-[#DC2626]'
                  : 'border-[#E5E7EB] focus:border-[#2563EB]'
              }`}
              required
            />
            {fieldErrors.title && (
              <p
                id="acc-title-error"
                className="mt-1.5 flex items-start gap-1.5 text-xs text-[#DC2626]"
              >
                <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                <span>{fieldErrors.title}</span>
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="acc-type"
              className="block text-xs font-medium text-[#172033] mb-1.5"
            >
              Account type
            </label>
            <select
              id="acc-type"
              value={accountType}
              onChange={(e) =>
                setAccountType(
                  e.target.value as 'checking' | 'savings' | 'treasury'
                )
              }
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-sm text-[#172033] focus:border-[#2563EB] focus:outline-none"
            >
              <option value="checking">Current Account</option>
              <option value="savings">Savings Account</option>
              <option value="treasury">Reserve Current Account</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="acc-deposit"
                className="block text-xs font-medium text-[#172033] mb-1.5"
              >
                Starting amount (₹ / INR)
              </label>
              <input
                id="acc-deposit"
                type="number"
                step="0.01"
                value={initialDepositInr}
                onChange={(e) => {
                  setInitialDepositInr(e.target.value);
                  setFieldErrors((prev) => ({
                    ...prev,
                    initialDepositInr: undefined,
                  }));
                }}
                aria-invalid={Boolean(fieldErrors.initialDepositInr)}
                aria-describedby={
                  fieldErrors.initialDepositInr ? 'acc-deposit-error' : undefined
                }
                className={`w-full rounded-lg border px-3.5 py-2.5 text-sm tabular-nums text-[#172033] focus:outline-none ${
                  fieldErrors.initialDepositInr
                    ? 'border-[#DC2626] focus:border-[#DC2626]'
                    : 'border-[#E5E7EB] focus:border-[#2563EB]'
                }`}
              />
              {fieldErrors.initialDepositInr && (
                <p
                  id="acc-deposit-error"
                  className="mt-1.5 flex items-start gap-1.5 text-xs text-[#DC2626]"
                >
                  <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <span>{fieldErrors.initialDepositInr}</span>
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="acc-limit"
                className="block text-xs font-medium text-[#172033] mb-1.5"
              >
                Daily spending limit (₹ / INR)
              </label>
              <input
                id="acc-limit"
                type="number"
                step="0.01"
                value={dailyLimitInr}
                onChange={(e) => {
                  setDailyLimitInr(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, dailyLimitInr: undefined }));
                }}
                aria-invalid={Boolean(fieldErrors.dailyLimitInr)}
                aria-describedby={
                  fieldErrors.dailyLimitInr ? 'acc-limit-error' : undefined
                }
                className={`w-full rounded-lg border px-3.5 py-2.5 text-sm tabular-nums text-[#172033] focus:outline-none ${
                  fieldErrors.dailyLimitInr
                    ? 'border-[#DC2626] focus:border-[#DC2626]'
                    : 'border-[#E5E7EB] focus:border-[#2563EB]'
                }`}
              />
              {fieldErrors.dailyLimitInr && (
                <p
                  id="acc-limit-error"
                  className="mt-1.5 flex items-start gap-1.5 text-xs text-[#DC2626]"
                >
                  <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <span>{fieldErrors.dailyLimitInr}</span>
                </p>
              )}
            </div>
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
              disabled={submitting}
              className="rounded-lg bg-[#2563EB] px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {submitting ? 'Creating account...' : 'Create Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
