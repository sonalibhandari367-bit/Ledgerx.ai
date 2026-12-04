import { CheckCircle2, Lock, Unlock, Users, XCircle } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api.ts';
import {
  formatCurrencyCents,
  getDemoIfscCode,
  getFriendlyAccountStatusLabel,
  getFriendlyAccountTypeLabel,
  type BankAccount,
  type LedgerUser,
} from '../types/ledger.ts';

interface CustomerManagementViewProps {
  user: LedgerUser | null;
  accounts: BankAccount[];
  onRefresh: () => Promise<void>;
  onNotify: (message: string) => void;
}

export function CustomerManagementView({
  user,
  accounts,
  onRefresh,
  onNotify,
}: CustomerManagementViewProps) {
  const [busyId, setBusyId] = useState<number | null>(null);

  const handleTogglePause = async (acc: BankAccount) => {
    if (acc.status === 'closed') return;
    setBusyId(acc.id);
    try {
      const nextStatus = acc.status === 'frozen' ? 'active' : 'frozen';
      await api.patch(`/accounts/${acc.id}/status`, { status: nextStatus });
      await onRefresh();
      onNotify(
        nextStatus === 'frozen'
          ? `${acc.title} has been paused.`
          : `${acc.title} is active again.`
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#172033]">
          Customer Management
        </h1>
        <p className="text-sm text-[#667085]">
          Review customer profile information and quickly pause or resume
          accounts when needed.
        </p>
      </div>

      {/* Customer Profile Card */}
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#111827] text-[#2563EB]">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <p className="text-base font-semibold text-[#172033]">
              {user?.displayName || 'Account Holder'}
            </p>
            <p className="text-xs text-[#667085]">
              {user?.email} · {accounts.length}{' '}
              {accounts.length === 1 ? 'account' : 'accounts'} managed
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-xs text-[#667085]">Combined Balance</p>
          <p className="text-lg font-bold tabular-nums text-[#172033]">
            {formatCurrencyCents(
              accounts.reduce((s, a) => s + Number(a.balanceCents), 0)
            )}
          </p>
        </div>
      </div>

      {/* Managed Accounts Table */}
      <div className="rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(17,24,39,0.04)] overflow-hidden">
        <div className="border-b border-[#E5E7EB] px-6 py-4">
          <h2 className="text-base font-semibold text-[#172033]">
            Account Status Controls
          </h2>
          <p className="text-xs text-[#667085]">
            Pause an account to temporarily block outgoing or incoming payments
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F5F7FB] text-xs font-medium text-[#667085]">
                <th className="py-3 px-6">Account</th>
                <th className="py-3 px-4">Number &amp; IFSC</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Balance</th>
                <th className="py-3 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] text-sm">
              {accounts.map((acc) => {
                const isFrozen = acc.status === 'frozen';
                const isClosed = acc.status === 'closed';
                return (
                  <tr key={acc.id} className="hover:bg-[#F5F7FB]">
                    <td className="py-4 px-6">
                      <p className="font-medium text-[#172033]">{acc.title}</p>
                      <p className="text-xs text-[#667085]">
                        {getFriendlyAccountTypeLabel(acc.accountType)}
                      </p>
                    </td>
                    <td className="py-4 px-4 text-xs text-[#667085] tabular-nums">
                      <span>{acc.accountNumber}</span>
                      <span className="block text-[11px] text-[#667085]">
                        Demo IFSC: {getDemoIfscCode(acc.accountNumber)}
                      </span>
                    </td>
                    <td className="py-4 px-4 text-xs">
                      {acc.status === 'active' ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#16A34A]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{getFriendlyAccountStatusLabel(acc.status)}</span>
                        </span>
                      ) : isFrozen ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#667085]">
                          <Lock className="h-3.5 w-3.5" />
                          <span>{getFriendlyAccountStatusLabel(acc.status)}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#DC2626]">
                          <XCircle className="h-3.5 w-3.5" />
                          <span>{getFriendlyAccountStatusLabel(acc.status)}</span>
                        </span>
                      )}
                    </td>
                    <td className="py-4 px-4 text-right text-xs font-semibold tabular-nums text-[#172033]">
                      {formatCurrencyCents(acc.balanceCents)}
                    </td>
                    <td className="py-4 px-6 text-right">
                      {!isClosed && (
                        <button
                          type="button"
                          disabled={busyId === acc.id}
                          onClick={() => handleTogglePause(acc)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#172033] hover:bg-[#F5F7FB] cursor-pointer disabled:opacity-50"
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
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
