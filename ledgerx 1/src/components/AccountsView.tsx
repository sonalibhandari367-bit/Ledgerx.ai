import axios from 'axios';
import {
  Check,
  CheckCircle2,
  Copy,
  Lock,
  Plus,
  ShieldCheck,
  Unlock,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api.ts';
import {
  formatCurrencyCents,
  getDemoIfscCode,
  getFriendlyAccountStatusLabel,
  getFriendlyAccountTypeLabel,
  splitCurrencyCents,
  type BankAccount,
  type SerializedException,
} from '../types/ledger.ts';
import { ExceptionAlert } from './ExceptionAlert.tsx';
import type { TransactionMode } from './TransactionModal.tsx';

interface AccountsViewProps {
  accounts: BankAccount[];
  onOpenNewAccount: () => void;
  onOpenTransaction: (mode: TransactionMode, accountId: number) => void;
  onRefresh: () => Promise<void>;
}

export function AccountsView({
  accounts,
  onOpenNewAccount,
  onOpenTransaction,
  onRefresh,
}: AccountsViewProps) {
  const [busyId, setBusyId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [caughtException, setCaughtException] =
    useState<SerializedException | null>(null);

  const handleStatusChange = async (
    accountId: number,
    status: 'active' | 'frozen' | 'closed'
  ) => {
    setBusyId(accountId);
    setCaughtException(null);
    try {
      await api.patch(`/accounts/${accountId}/status`, { status });
      await onRefresh();
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.data?.exception) {
        setCaughtException(err.response.data.exception as SerializedException);
        await onRefresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleCopy = async (acc: BankAccount) => {
    await navigator.clipboard.writeText(acc.accountNumber);
    setCopiedId(acc.id);
    setTimeout(() => setCopiedId((p) => (p === acc.id ? null : p)), 1500);
  };

  const totalBalanceCents = accounts.reduce(
    (s, a) => s + Number(a.balanceCents),
    0
  );
  const activeCount = accounts.filter((a) => a.status === 'active').length;
  const pausedCount = accounts.filter((a) => a.status === 'frozen').length;
  const totalDailyLimitCents = accounts
    .filter((a) => a.status === 'active')
    .reduce((s, a) => s + Number(a.dailyLimitCents), 0);

  return (
    <div className="space-y-4">
      {/* Compact Header with Single "Open New Account" Button */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#172033]">
            Accounts You Manage
          </h1>
          <p className="text-xs text-[#667085]">
            Check balances, open a new account, or pause an account anytime.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewAccount}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Open New Account</span>
        </button>
      </div>

      {caughtException && (
        <ExceptionAlert
          exception={caughtException}
          onDismiss={() => setCaughtException(null)}
        />
      )}

      {accounts.length === 0 ? (
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-8 text-center space-y-4 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
          <p className="text-sm text-[#667085]">
            You don&apos;t have an account yet. Create one to get started.
          </p>
          <button
            type="button"
            onClick={onOpenNewAccount}
            className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Open New Account</span>
          </button>
        </div>
      ) : (
        <>
          {/* Compact 4-Card Summary Strip with Small Icons */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#667085]">
                  Total Balance (INR)
                </p>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-[#2563EB]">
                  <Wallet className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1.5 text-lg font-bold tabular-nums text-[#172033]">
                {formatCurrencyCents(totalBalanceCents)}
              </p>
            </div>

            <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#667085]">
                  Active Accounts
                </p>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-[#16A34A]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1.5 text-lg font-bold tabular-nums text-[#16A34A]">
                {activeCount}
              </p>
            </div>

            <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#667085]">
                  Paused Accounts
                </p>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F5F7FB] text-[#667085]">
                  <Lock className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1.5 text-lg font-bold tabular-nums text-[#667085]">
                {pausedCount}
              </p>
            </div>

            <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#667085]">
                  Active Daily Limit
                </p>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-[#2563EB]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1.5 text-lg font-bold tabular-nums text-[#172033]">
                {formatCurrencyCents(totalDailyLimitCents)}
              </p>
            </div>
          </div>

          {/* Equal Two-Column Account Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {accounts.map((acc) => {
              const isFrozen = acc.status === 'frozen';
              const isClosed = acc.status === 'closed';
              const splitBal = splitCurrencyCents(acc.balanceCents);
              return (
                <div
                  key={acc.id}
                  className="rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_2px_rgba(17,24,39,0.04)] flex flex-col justify-between h-full transition-colors hover:border-slate-300"
                >
                  <div className="space-y-3">
                    {/* 1. Account Type, Name, Status Badge */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#2563EB]">
                          {getFriendlyAccountTypeLabel(acc.accountType)}
                        </p>
                        <h2 className="mt-0.5 text-base font-semibold text-[#172033] truncate">
                          {acc.title}
                        </h2>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium shrink-0 ${
                          acc.status === 'active'
                            ? 'border-emerald-200 bg-emerald-50 text-[#16A34A]'
                            : isFrozen
                              ? 'border-[#E5E7EB] bg-[#F5F7FB] text-[#667085]'
                              : 'border-red-200 bg-red-50 text-[#DC2626]'
                        }`}
                      >
                        {acc.status === 'active' && (
                          <CheckCircle2 className="h-3 w-3" />
                        )}
                        {isFrozen && <Lock className="h-3 w-3" />}
                        {isClosed && <XCircle className="h-3 w-3" />}
                        <span>{getFriendlyAccountStatusLabel(acc.status)}</span>
                      </span>
                    </div>

                    {/* 2. Balance */}
                    <p className="text-2xl font-bold tracking-tight tabular-nums text-[#172033]">
                      {splitBal.sign}
                      {splitBal.whole}
                      <span className="font-medium text-[#667085]">
                        {splitBal.fraction}
                      </span>
                    </p>

                    {/* 3. Account Number with Copy Button, IFSC & Daily Limit */}
                    <div className="space-y-1.5 text-xs text-[#667085]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-medium text-[#172033] tabular-nums">
                            {acc.accountNumber}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(acc)}
                            aria-label={`Copy ${acc.accountNumber}`}
                            className="rounded p-1 text-[#667085] hover:bg-[#F5F7FB] hover:text-[#172033] transition-colors cursor-pointer"
                          >
                            {copiedId === acc.id ? (
                              <Check className="h-3 w-3 text-[#16A34A]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </button>
                        </div>
                        <span className="tabular-nums">
                          Demo IFSC: {getDemoIfscCode(acc.accountNumber)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Daily limit</span>
                        <span className="font-medium tabular-nums text-[#172033]">
                          {formatCurrencyCents(acc.dailyLimitCents)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 4. Clearly Labelled Actions */}
                  <div className="mt-4 pt-3 border-t border-[#E5E7EB] flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenTransaction('deposit', acc.id)}
                      className="flex-1 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#172033] hover:bg-[#F5F7FB] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Add Money
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenTransaction('transfer', acc.id)}
                      className="flex-1 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Send Money
                    </button>
                    {!isClosed && (
                      <button
                        type="button"
                        disabled={busyId === acc.id}
                        onClick={() =>
                          handleStatusChange(
                            acc.id,
                            isFrozen ? 'active' : 'frozen'
                          )
                        }
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#172033] hover:bg-[#F5F7FB] transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        {isFrozen ? (
                          <>
                            <Unlock className="h-3.5 w-3.5 text-[#16A34A]" />
                            <span>Resume Account</span>
                          </>
                        ) : (
                          <>
                            <Lock className="h-3.5 w-3.5 text-[#667085]" />
                            <span>Pause Account</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(17,24,39,0.04)] overflow-hidden">
            <div className="border-b border-[#E5E7EB] px-6 py-4">
              <h2 className="text-base font-semibold text-[#172033]">
                Account Controls &amp; Details
              </h2>
              <p className="text-xs text-[#667085]">
                Add money, withdraw, send a transfer, pause, or close an account safely
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F5F7FB] text-xs font-medium text-[#667085]">
                    <th className="py-3 px-6">Account Name</th>
                    <th className="py-3 px-4">Account Number &amp; IFSC</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Daily Limit</th>
                    <th className="py-3 px-4 text-right">Available Balance</th>
                    <th className="py-3 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] text-sm">
                  {accounts.map((acc) => {
                    const isFrozen = acc.status === 'frozen';
                    const isClosed = acc.status === 'closed';
                    return (
                      <tr
                        key={acc.id}
                        className="hover:bg-[#F5F7FB] transition-colors"
                      >
                        <td className="py-4 px-6">
                          <p className="font-medium text-[#172033]">
                            {acc.title}
                          </p>
                          <p className="text-xs text-[#667085]">
                            {getFriendlyAccountTypeLabel(acc.accountType)}
                          </p>
                        </td>
                        <td className="py-4 px-4 text-xs text-[#667085] whitespace-nowrap tabular-nums">
                          <span>{acc.accountNumber}</span>
                          <span className="block text-[11px] text-[#667085]">
                            Demo IFSC: {getDemoIfscCode(acc.accountNumber)}
                          </span>
                        </td>
                        <td className="py-4 px-4 whitespace-nowrap">
                          {acc.status === 'active' && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#16A34A]">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Active</span>
                            </span>
                          )}
                          {isFrozen && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#667085]">
                              <Lock className="h-3.5 w-3.5" />
                              <span>Paused</span>
                            </span>
                          )}
                          {isClosed && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#DC2626]">
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Closed</span>
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-4 text-right text-xs tabular-nums text-[#667085] whitespace-nowrap">
                          {formatCurrencyCents(acc.dailyLimitCents)}
                        </td>
                        <td className="py-4 px-4 text-right text-sm font-semibold tabular-nums text-[#172033] whitespace-nowrap">
                          {formatCurrencyCents(acc.balanceCents)}
                        </td>
                        <td className="py-4 px-6 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => onOpenTransaction('deposit', acc.id)}
                              className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-[#172033] hover:bg-[#F5F7FB] cursor-pointer"
                            >
                              Add Money
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenTransaction('withdrawal', acc.id)}
                              className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-[#172033] hover:bg-[#F5F7FB] cursor-pointer"
                            >
                              Withdraw
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenTransaction('transfer', acc.id)}
                              className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-[#2563EB] hover:bg-blue-50 cursor-pointer"
                            >
                              Send Money
                            </button>
                            {!isClosed && (
                              <button
                                type="button"
                                disabled={busyId === acc.id}
                                onClick={() =>
                                  handleStatusChange(
                                    acc.id,
                                    isFrozen ? 'active' : 'frozen'
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-[#172033] hover:bg-[#F5F7FB] disabled:opacity-50 cursor-pointer"
                              >
                                {isFrozen ? (
                                  <>
                                    <Unlock className="h-3.5 w-3.5 text-[#16A34A]" />
                                    <span>Resume</span>
                                  </>
                                ) : (
                                  <>
                                    <Lock className="h-3.5 w-3.5 text-[#667085]" />
                                    <span>Pause</span>
                                  </>
                                )}
                              </button>
                            )}
                            {!isClosed && (
                              <button
                                type="button"
                                disabled={busyId === acc.id}
                                onClick={() => handleStatusChange(acc.id, 'closed')}
                                className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#DC2626] hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                              >
                                Close
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
