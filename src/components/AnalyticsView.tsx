import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatCompactInr,
  formatCurrencyInr,
  formatShortInDate,
  getFriendlyExceptionCopy,
  type AnalyticsPayload,
} from '../types/ledger.ts';

interface AnalyticsViewProps {
  analytics: AnalyticsPayload | null;
}

export function AnalyticsView({ analytics }: AnalyticsViewProps) {
  if (!analytics) {
    return (
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-8 text-center text-sm text-[#667085] shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
        Getting your insights ready...
      </div>
    );
  }

  const {
    summary,
    cashflowSeries,
    categoryBreakdown,
    anomalies,
    exceptionDistribution,
  } = analytics;

  const formattedSeries = cashflowSeries.map((item) => ({
    ...item,
    displayDate: formatShortInDate(item.fullDate),
  }));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#172033]">
          Insights
        </h1>
        <p className="text-sm text-[#667085]">
          Understand how money moves through your accounts, where you spend most,
          and which payments stand out.
        </p>
      </div>

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
          <p className="text-xs font-medium text-[#667085]">Average Payment</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-[#172033]">
            {formatCurrencyInr(summary.meanTransaction)}
          </p>
          <p className="mt-1 text-xs text-[#667085]">
            Across {summary.transactionCount}{' '}
            {summary.transactionCount === 1 ? 'record' : 'records'}
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
          <p className="text-xs font-medium text-[#667085]">Typical Payment</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-[#172033]">
            {formatCurrencyInr(summary.medianTransaction)}
          </p>
          <p className="mt-1 text-xs text-[#667085]">
            Middle amount of your payments
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
          <p className="text-xs font-medium text-[#667085]">Payment Range</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-[#172033]">
            {formatCurrencyInr(summary.stdDevTransaction)}
          </p>
          <p className="mt-1 text-xs text-[#667085]">
            How much your payment sizes vary
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
          <p className="text-xs font-medium text-[#667085]">Net Change</p>
          <p
            className={`mt-2 text-2xl font-bold tabular-nums ${
              summary.netFlow >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
            }`}
          >
            {summary.netFlow >= 0 ? '+' : ''}
            {formatCurrencyInr(summary.netFlow)}
          </p>
          <p className="mt-1 text-xs text-[#667085]">
            Money received minus money spent
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#172033]">
                Money In vs. Money Out
              </h2>
              <p className="text-xs text-[#667085]">
                Daily totals alongside your recent average trend
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#667085]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#16A34A]" />
                <span>Money In</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#DC2626]" />
                <span>Money Out</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-3 bg-[#172033]" />
                <span>Average</span>
              </span>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={formattedSeries}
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
                  maxBarSize={22}
                />
                <Bar
                  dataKey="outflow"
                  name="Money Out"
                  fill="#DC2626"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={22}
                />
                <Line
                  type="monotone"
                  dataKey="rollingAvg"
                  name="Recent Average"
                  stroke="#172033"
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#172033' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
          <div className="mb-6">
            <h2 className="text-base font-semibold text-[#172033]">
              Where Your Money Goes
            </h2>
            <p className="text-xs text-[#667085]">
              Total activity grouped by category
            </p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={categoryBreakdown}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 16, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#E5E7EB"
                  horizontal={false}
                />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: '#667085' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCompactInr(Number(v ?? 0))}
                />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={116}
                  tick={{ fontSize: 11, fill: '#172033' }}
                  axisLine={false}
                  tickLine={false}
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
                  dataKey="amount"
                  name="Total"
                  fill="#2563EB"
                  radius={[0, 4, 4, 0]}
                  maxBarSize={24}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Unusual Payments & Safety Checks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(17,24,39,0.04)] overflow-hidden">
          <div className="border-b border-[#E5E7EB] px-6 py-4">
            <h2 className="text-base font-semibold text-[#172033]">
              Unusually Large Payments
            </h2>
            <p className="text-xs text-[#667085]">
              Transactions that stand out compared to your normal activity
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F5F7FB] text-xs font-medium text-[#667085]">
                  <th className="py-3 px-6">Reference</th>
                  <th className="py-3 px-4">Note</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-6 text-right">Difference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] text-sm">
                {anomalies.map((item) => (
                  <tr key={item.id} className="hover:bg-[#F5F7FB]">
                    <td className="py-3 px-6 text-xs text-[#667085] whitespace-nowrap tabular-nums">
                      {item.referenceId}
                    </td>
                    <td className="py-3 px-4 text-[#172033] max-w-[220px] truncate">
                      {item.description}
                    </td>
                    <td className="py-3 px-4 text-right text-xs font-semibold tabular-nums text-[#172033] whitespace-nowrap">
                      {formatCurrencyInr(item.amount)}
                    </td>
                    <td className="py-3 px-6 text-right text-xs font-medium text-[#DC2626] whitespace-nowrap tabular-nums">
                      {Math.abs(item.zScore).toFixed(1)}× above typical
                    </td>
                  </tr>
                ))}
                {anomalies.length === 0 && (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-8 text-center text-sm text-[#667085]"
                    >
                      All of your recent payments look normal and consistent.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(17,24,39,0.04)] overflow-hidden self-start">
          <div className="border-b border-[#E5E7EB] px-6 py-4">
            <h2 className="text-base font-semibold text-[#172033]">
              Blocked Mistakes Summary
            </h2>
            <p className="text-xs text-[#667085]">
              How often each safety rule protected your accounts
            </p>
          </div>
          <div className="divide-y divide-[#E5E7EB]">
            {exceptionDistribution.map((row) => {
              const friendly = getFriendlyExceptionCopy(row.exceptionClass);
              return (
                <div
                  key={row.exceptionClass}
                  className="flex items-center justify-between px-6 py-3.5 text-sm"
                >
                  <span className="text-xs font-medium text-[#172033]">
                    {friendly.title}
                  </span>
                  <span className="text-xs font-semibold tabular-nums text-[#DC2626]">
                    {row.count} {row.count === 1 ? 'time' : 'times'}
                  </span>
                </div>
              );
            })}
            {exceptionDistribution.length === 0 && (
              <div className="p-6 text-center text-sm text-[#667085]">
                No blocked mistakes recorded yet.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
