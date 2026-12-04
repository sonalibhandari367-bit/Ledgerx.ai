import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Lock,
  Plus,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatCompactInr,
  formatCurrencyCents,
  formatCurrencyInr,
  formatShortInDate,
  getDemoIfscCode,
  getFriendlyAccountStatusLabel,
  getFriendlyAccountTypeLabel,
  getFriendlyExceptionCopy,
  getFriendlyTxTypeLabel,
  splitCurrencyCents,
  type AnalyticsPayload,
  type BankAccount,
  type ExceptionLogRow,
  type LedgerTransaction,
} from '../types/ledger.ts';
import type { TransactionMode } from './TransactionModal.tsx';

interface OverviewViewProps {
  firstName: string;
  accounts: BankAccount[];
  transactions: LedgerTransaction[];
  exceptions: ExceptionLogRow[];
  analytics: AnalyticsPayload | null;
  onOpenTransaction: (mode: TransactionMode, accountId?: number) => void;
  onOpenNewAccount: () => void;
  onNavigate: (
    tab: 'overview' | 'accounts' | 'ledger' | 'analytics' | 'exceptions'
  ) => void;
}

function parseExceptionContext(
  detailsJson: string
): Record<string, string | number | boolean | null | undefined> | undefined {
  try {
    const parsed = JSON.parse(detailsJson);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, string | number | boolean | null | undefined>;
    }
  } catch {
    // ignore malformed details
  }
  return undefined;
}

export function OverviewView({
  firstName,
  accounts,
  transactions,
  exceptions,
  analytics,
  onOpenTransaction,
  onOpenNewAccount,
  onNavigate,
}: OverviewViewProps) {
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const totalLiquidityCents = accounts.reduce(
    (sum, acc) => sum + Number(acc.balanceCents),
    0
  );
  const splitTotal = splitCurrencyCents(totalLiquidityCents);
  const netFlow = analytics?.summary.netFlow ?? 0;

  const recentTx = transactions.slice(0, 6);
  const recentEx = exceptions.slice(0, 4);

  const chartData = (analytics?.cashflowSeries ?? []).map((item) => ({
    ...item,
    displayDate: formatShortInDate(item.fullDate),
  }));

  const handleCopyAccount = async (acc: BankAccount) => {
    await navigator.clipboard.writeText(acc.accountNumber);
    setCopiedId(acc.id);
    setTimeout(() => setCopiedId((prev) => (prev === acc.id ? null : prev)), 1500);
  };

  return (
    <div className="space-y-8">
      {/* Header & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-[#172033]">
            Welcome back, {firstName}
          </h1>
          <p className="text-sm text-[#667085]">
            Overview of your INR accounts, daily cashflow, and account protection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenTransaction('deposit')}
            disabled={accounts.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-medium text-[#172033] hover:bg-[#F5F7FB] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowDownLeft className="h-3.5 w-3.5 text-[#16A34A]" />
            <span>Add Money</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenTransaction('withdrawal')}
            disabled={accounts.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-medium text-[#172033] hover:bg-[#F5F7FB] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowUpRight className="h-3.5 w-3.5 text-[#DC2626]" />
            <span>Withdraw</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenTransaction('transfer')}
            disabled={accounts.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span>Send Money</span>
          </button>
        </div>
      </div>

      {/* 1. Four Equal Summary Cards */}
      <section aria-label="Account summary" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)] flex flex-col justify-between gap-2">
          <p className="text-xs font-medium text-[#667085]">Total Balance</p>
          <p className="text-2xl font-bold tracking-tight tabular-nums text-[#172033]">
            {splitTotal.sign}
            {splitTotal.whole}
            <span className="font-medium text-[#667085]">{splitTotal.fraction}</span>
          </p>
          <p
            className={`inline-flex items-center gap-1 text-xs font-medium tabular-nums ${
              netFlow >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
            }`}
          >
            {netFlow >= 0 ? (
              <TrendingUp className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <TrendingDown className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>
              {netFlow >= 0 ? '+' : ''}
              {formatCurrencyInr(netFlow)} net change
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)] flex flex-col justify-between gap-2">
          <p className="text-xs font-medium text-[#667085]">Money In</p>
          <p className="text-2xl font-bold tracking-tight tabular-nums text-[#16A34A]">
            +{formatCurrencyInr(analytics?.summary.totalInflow ?? 0)}
          </p>
          <p className="text-xs text-[#667085]">
            Deposits &amp; incoming transfers
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)] flex flex-col justify-between gap-2">
          <p className="text-xs font-medium text-[#667085]">Money Out</p>
          <p className="text-2xl font-bold tracking-tight tabular-nums text-[#DC2626]">
            -{formatCurrencyInr(analytics?.summary.totalOutflow ?? 0)}
          </p>
          <p className="text-xs text-[#667085]">
            Withdrawals &amp; outgoing transfers
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)] flex flex-col justify-between gap-2">
          <p className="text-xs font-medium text-[#667085]">Blocked Transactions</p>
          <p
            className={`text-2xl font-bold tracking-tight tabular-nums ${
              exceptions.length > 0 ? 'text-[#DC2626]' : 'text-[#172033]'
            }`}
          >
            {exceptions.length}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('exceptions')}
            className="text-left text-xs font-medium text-[#2563EB] hover:text-blue-800 cursor-pointer w-fit"
          >
            View safety checks →
          </button>
        </div>
      </section>

      {/* 2. Account Cards — Equal size and identical style */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#172033]">
              Accounts You Manage
            </h2>
            <p className="text-xs text-[#667085]">
              {accounts.length} INR {accounts.length === 1 ? 'account' : 'accounts'} · Demo IFSC enabled
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewAccount}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:text-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Open New Account</span>
          </button>
        </div>

        {accounts.length === 0 ? (
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-8 text-center space-y-3 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
            <p className="text-sm text-[#667085]">
              You don&apos;t have an account yet. Create one to get started.
            </p>
            <button
              type="button"
              onClick={onOpenNewAccount}
              className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Open New Account</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {accounts.map((acc) => {
              const isFrozen = acc.status === 'frozen';
              const isClosed = acc.status === 'closed';
              const splitBal = splitCurrencyCents(acc.balanceCents);

              return (
                <div
                  key={acc.id}
                  className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)] flex flex-col justify-between h-full transition-colors hover:border-slate-300"
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#2563EB]">
                          {getFriendlyAccountTypeLabel(acc.accountType)}
                        </p>
                        <h3 className="mt-0.5 text-base font-semibold text-[#172033] truncate">
                          {acc.title}
                        </h3>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium shrink-0 ${
                          acc.status === 'active'
                            ? 'text-[#16A34A]'
                            : isFrozen
                              ? 'text-[#667085]'
                              : 'text-[#DC2626]'
                        }`}
                      >
                        {acc.status === 'active' && (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        {isFrozen && <Lock className="h-3.5 w-3.5" />}
                        {isClosed && <AlertCircle className="h-3.5 w-3.5" />}
                        <span>{getFriendlyAccountStatusLabel(acc.status)}</span>
                      </span>
                    </div>

                    <div>
                      <p className="text-2xl font-bold tracking-tight tabular-nums text-[#172033]">
                        {splitBal.sign}
                        {splitBal.whole}
                        <span className="font-medium text-[#667085]">
                          {splitBal.fraction}
                        </span>
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#667085]">
                        <span className="tabular-nums">{acc.accountNumber}</span>
                        <button
                          type="button"
                          onClick={() => handleCopyAccount(acc)}
                          aria-label={`Copy account number ${acc.accountNumber}`}
                          className="rounded p-1 text-[#667085] hover:bg-[#F5F7FB] hover:text-[#172033] transition-colors cursor-pointer"
                        >
                          {copiedId === acc.id ? (
                            <Check className="h-3 w-3 text-[#16A34A]" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                        <span className="tabular-nums">
                          · Demo IFSC: {getDemoIfscCode(acc.accountNumber)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 pt-4 border-t border-[#E5E7EB] space-y-3">
                    <div className="flex items-center justify-between text-xs text-[#667085]">
                      <span>Daily limit</span>
                      <span className="font-medium tabular-nums text-[#172033]">
                        {formatCurrencyCents(acc.dailyLimitCents)}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenTransaction('deposit', acc.id)}
                        className="rounded-lg border border-[#E5E7EB] bg-white px-2 py-1.5 text-xs font-medium text-[#172033] hover:bg-[#F5F7FB] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Add Money
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenTransaction('withdrawal', acc.id)}
                        className="rounded-lg border border-[#E5E7EB] bg-white px-2 py-1.5 text-xs font-medium text-[#172033] hover:bg-[#F5F7FB] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Withdraw
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenTransaction('transfer', acc.id)}
                        className="rounded-lg bg-[#2563EB] px-2 py-1.5 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Send Money
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Grouped Bar Chart (2/3) + Compact Safety Alerts (1/3) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div>
              <h2 className="text-base font-semibold text-[#172033]">
                Money In vs. Money Out
              </h2>
              <p className="text-xs text-[#667085]">
                Exact daily totals for incoming and outgoing money
              </p>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-4 text-xs text-[#667085]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#16A34A]" />
                  <span>Money In</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#DC2626]" />
                  <span>Money Out</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('analytics')}
                className="text-xs font-semibold text-[#2563EB] hover:text-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                See all insights →
              </button>
            </div>
          </div>

          <div className="h-64 w-full">
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  barGap={4}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#E5E7EB"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="displayDate"
                    tick={{ fontSize: 11, fill: '#667085' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#667085' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatCompactInr(Number(v ?? 0))}
                  />
                  <Tooltip
                    cursor={{ fill: '#F5F7FB' }}
                    contentStyle={{
                      backgroundColor: '#111827',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: '10px',
                      color: '#FFFFFF',
                      fontSize: '12px',
                    }}
                    formatter={(value) => formatCurrencyInr(Number(value ?? 0))}
                  />
                  <Bar
                    dataKey="inflow"
                    name="Money In"
                    fill="#16A34A"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                  />
                  <Bar
                    dataKey="outflow"
                    name="Money Out"
                    fill="#DC2626"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-[#667085]">
                Add or send money to see your daily totals here.
              </div>
            )}
          </div>
        </div>

        {/* Safety Alerts — Sized naturally to content, zero empty void */}
        <div className="lg:col-span-4 rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(17,24,39,0.04)] overflow-hidden self-start">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] px-6 py-4">
            <div>
              <h2 className="text-base font-semibold text-[#172033]">
                Safety Alerts
              </h2>
              <p className="text-xs text-[#667085]">
                Recent blocked attempts
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('exceptions')}
              className="text-xs font-semibold text-[#2563EB] hover:text-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Safety Lab →
            </button>
          </div>

          {recentEx.length > 0 ? (
            <div className="divide-y divide-[#E5E7EB]">
              {recentEx.map((ex) => {
                const friendly = getFriendlyExceptionCopy(
                  ex.exceptionClass,
                  parseExceptionContext(ex.detailsJson)
                );
                return (
                  <div
                    key={ex.id}
                    className="px-6 py-3.5 hover:bg-[#F5F7FB] space-y-1 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#DC2626]">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>{friendly.title}</span>
                      </span>
                      <span className="text-xs text-[#667085] shrink-0">
                        {formatShortInDate(ex.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[#667085] leading-relaxed">
                      {friendly.message}
                    </p>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-6 text-center space-y-2">
              <ShieldCheck className="h-6 w-6 text-[#16A34A] mx-auto" />
              <p className="text-xs font-medium text-[#172033]">
                All clear
              </p>
              <p className="text-xs text-[#667085]">
                No blocked payments recorded yet.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* 4. Recent Transactions Table */}
      <div className="rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(17,24,39,0.04)] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#172033]">
              Recent Transactions
            </h2>
            <p className="text-xs text-[#667085]">
              Your latest deposits, withdrawals, and transfers
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('ledger')}
            className="text-xs font-semibold text-[#2563EB] hover:text-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            View All →
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F5F7FB] text-xs font-medium text-[#667085]">
                <th className="py-3 px-6">Date</th>
                <th className="py-3 px-4">Description</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-6 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] text-sm">
              {recentTx.map((tx) => {
                const isCredit =
                  tx.txType === 'deposit' || tx.txType === 'transfer_in';
                const splitAmt = splitCurrencyCents(tx.amountCents);
                return (
                  <tr
                    key={tx.id}
                    onClick={() => onNavigate('ledger')}
                    className="hover:bg-[#F5F7FB] transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-6 text-xs text-[#667085] whitespace-nowrap tabular-nums">
                      {formatShortInDate(tx.createdAt)}
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-sm font-medium text-[#172033] truncate max-w-[300px]">
                        {tx.description}
                      </p>
                      <p className="text-xs text-[#667085]">
                        {tx.referenceId} · {tx.category}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#667085] whitespace-nowrap">
                      {getFriendlyTxTypeLabel(tx.txType)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right text-xs font-semibold tabular-nums whitespace-nowrap ${
                        isCredit ? 'text-[#16A34A]' : 'text-[#DC2626]'
                      }`}
                    >
                      {isCredit ? '+' : '-'}
                      {splitAmt.sign}
                      {splitAmt.whole}
                      <span className="font-normal opacity-80">
                        {splitAmt.fraction}
                      </span>
                    </td>
                    <td className="py-3 px-6 text-right text-xs font-medium text-[#16A34A] whitespace-nowrap">
                      Completed
                    </td>
                  </tr>
                );
              })}
              {recentTx.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="py-8 text-center text-sm text-[#667085]"
                  >
                    You haven&apos;t made any transactions yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
