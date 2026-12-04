import {
  BarChart3,
  CheckCircle2,
  FileSpreadsheet,
  FileUp,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

function formatPaySimValue(value: number): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

interface ParsedPaySimRow {
  step: number;
  type: string;
  amount: number;
  nameOrig: string;
  nameDest: string;
  isFraud: number;
}

interface DatasetSummary {
  fileName: string;
  totalRowsRaw: number;
  missingFieldsFixed: number;
  duplicatesRemoved: number;
  cleanRowCount: number;
  totalVolume: number;
  flaggedCount: number;
  typeBreakdown: Array<{ type: string; count: number; volume: number }>;
  sampleRows: ParsedPaySimRow[];
}

type ProcessingStage =
  | 'idle'
  | 'checking'
  | 'missing'
  | 'duplicates'
  | 'preparing'
  | 'complete';

const STAGE_STEPS: Array<{ id: ProcessingStage; title: string; detail: string }> = [
  {
    id: 'checking',
    title: 'Checking Your File',
    detail: 'Making sure columns and numbers are readable.',
  },
  {
    id: 'missing',
    title: 'Finding Missing Information',
    detail: 'Checking for blank values or incomplete rows.',
  },
  {
    id: 'duplicates',
    title: 'Removing Duplicate Records',
    detail: 'Making sure no payment is counted twice.',
  },
  {
    id: 'preparing',
    title: 'Preparing Your Data',
    detail: 'Grouping payments by type and summarizing totals.',
  },
];

const SAMPLE_PAYSIM_CSV = `step,type,amount,nameOrig,oldbalanceOrg,newbalanceOrig,nameDest,oldbalanceDest,newbalanceDest,isFraud
1,PAYMENT,9839.64,C1231006815,170136.0,160296.36,M1979787155,0.0,0.0,0
1,PAYMENT,1864.28,C1666544295,21249.0,19384.72,M2044282225,0.0,0.0,0
1,TRANSFER,181.00,C1305486145,181.0,0.0,C553264065,0.0,0.0,1
1,CASH_OUT,181.00,C840083671,181.0,0.0,C38997010,21182.0,0.0,1
2,CASH_IN,4250.50,C1449201122,12000.0,16250.50,C2011223344,5000.0,9250.50,0
2,PAYMENT,1864.28,C1666544295,21249.0,19384.72,M2044282225,0.0,0.0,0
2,DEBIT,520.00,C981122334,8500.0,7980.0,C445566778,1000.0,1520.0,0
3,TRANSFER,14500.00,C771122990,25000.0,10500.0,C882233441,0.0,14500.0,0
3,CASH_OUT,8200.00,C551100229,10200.0,2000.0,C119988776,1200.0,9400.0,0
4,PAYMENT,,C334455667,4000.0,4000.0,M998877665,0.0,0.0,0
4,CASH_IN,6100.00,C223344556,9000.0,15100.0,C667788990,0.0,6100.0,0
5,TRANSFER,24000.00,C112233445,24000.0,0.0,C990011223,0.0,24000.0,1`;

function parseAndCleanCsv(fileName: string, csvText: string): DatasetSummary {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return {
      fileName,
      totalRowsRaw: 0,
      missingFieldsFixed: 0,
      duplicatesRemoved: 0,
      cleanRowCount: 0,
      totalVolume: 0,
      flaggedCount: 0,
      typeBreakdown: [],
      sampleRows: [],
    };
  }

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const idxStep = headers.indexOf('step');
  const idxType = headers.indexOf('type');
  const idxAmount = headers.indexOf('amount');
  const idxOrig = headers.indexOf('nameorig');
  const idxDest = headers.indexOf('namedest');
  const idxFraud = headers.indexOf('isfraud');

  let missingFieldsFixed = 0;
  let duplicatesRemoved = 0;
  const seenSignatures = new Set<string>();
  const cleanRows: ParsedPaySimRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim());
    const rawType = idxType >= 0 ? cols[idxType] || '' : cols[1] || '';
    const rawAmt = idxAmount >= 0 ? cols[idxAmount] || '' : cols[2] || '';
    const rawOrig = idxOrig >= 0 ? cols[idxOrig] || '' : cols[3] || '';
    const rawDest = idxDest >= 0 ? cols[idxDest] || '' : cols[4] || '';
    const rawStep = idxStep >= 0 ? cols[idxStep] || '1' : '1';
    const rawFraud = idxFraud >= 0 ? cols[idxFraud] || '0' : '0';

    const parsedAmt = Number(rawAmt);
    if (!rawType || !rawAmt || !Number.isFinite(parsedAmt)) {
      missingFieldsFixed++;
      continue;
    }

    const signature = `${rawStep}|${rawType}|${parsedAmt.toFixed(2)}|${rawOrig}|${rawDest}`;
    if (seenSignatures.has(signature)) {
      duplicatesRemoved++;
      continue;
    }
    seenSignatures.add(signature);

    cleanRows.push({
      step: Number(rawStep) || 1,
      type: rawType.toUpperCase(),
      amount: parsedAmt,
      nameOrig: rawOrig || 'Unknown Sender',
      nameDest: rawDest || 'Unknown Receiver',
      isFraud: Number(rawFraud) === 1 ? 1 : 0,
    });
  }

  const byType = new Map<string, { count: number; volume: number }>();
  let totalVolume = 0;
  let flaggedCount = 0;

  for (const row of cleanRows) {
    totalVolume += row.amount;
    if (row.isFraud === 1) flaggedCount++;
    const curr = byType.get(row.type) || { count: 0, volume: 0 };
    curr.count += 1;
    curr.volume += row.amount;
    byType.set(row.type, curr);
  }

  const typeBreakdown = Array.from(byType.entries())
    .map(([type, stats]) => ({
      type,
      count: stats.count,
      volume: Number(stats.volume.toFixed(2)),
    }))
    .sort((a, b) => b.volume - a.volume);

  return {
    fileName,
    totalRowsRaw: lines.length - 1,
    missingFieldsFixed,
    duplicatesRemoved,
    cleanRowCount: cleanRows.length,
    totalVolume: Number(totalVolume.toFixed(2)),
    flaggedCount,
    typeBreakdown,
    sampleRows: cleanRows.slice(0, 8),
  };
}

export function DataAnalysisView() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [stage, setStage] = useState<ProcessingStage>('idle');
  const [summary, setSummary] = useState<DatasetSummary | null>(null);
  const [showSummaryDetails, setShowSummaryDetails] = useState(true);
  const [fileError, setFileError] = useState<string | null>(null);

  const runPipeline = (fileName: string, csvText: string) => {
    setFileError(null);
    setSummary(null);
    setStage('checking');

    setTimeout(() => setStage('missing'), 300);
    setTimeout(() => setStage('duplicates'), 600);
    setTimeout(() => setStage('preparing'), 900);
    setTimeout(() => {
      const result = parseAndCleanCsv(fileName, csvText);
      if (result.cleanRowCount === 0) {
        setFileError(
          'We could not find valid transaction rows in that file. Please upload a CSV file with transaction types and amounts.'
        );
        setStage('idle');
        return;
      }
      setSummary(result);
      setStage('complete');
      setShowSummaryDetails(true);
    }, 1200);
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setFileError('Please choose a CSV file smaller than 5 MB.');
      return;
    }
    const text = await file.text();
    runPipeline(file.name, text);
    e.target.value = '';
  };

  const handleLoadSample = () => {
    runPipeline('paysim_sample_transactions.csv', SAMPLE_PAYSIM_CSV);
  };

  const activeStageIndex = STAGE_STEPS.findIndex((s) => s.id === stage);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#172033]">
            Data Analysis
          </h1>
          <p className="text-sm text-[#667085]">
            Upload transaction files (such as PaySim datasets) to clean missing
            values, remove duplicates, and view a clear summary. PaySim values
            remain in their original simulated dataset units (not converted to INR).
          </p>
        </div>

        <div className="flex items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileSelected}
            className="hidden"
          />
          <button
            type="button"
            onClick={handleLoadSample}
            className="inline-flex items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-medium text-[#172033] hover:bg-[#F5F7FB] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
            <span>Try Sample Data</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileUp className="h-3.5 w-3.5" />
            <span>Upload Transaction Data</span>
          </button>
        </div>
      </div>

      {fileError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#DC2626]"
        >
          {fileError}
        </div>
      )}

      {/* Step-by-step friendly processing view */}
      {stage !== 'idle' && stage !== 'complete' && (
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)] space-y-4">
          <p className="text-base font-semibold text-[#172033]">
            Getting your data ready...
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {STAGE_STEPS.map((item, idx) => {
              const isDone = idx < activeStageIndex;
              const isCurrent = idx === activeStageIndex;
              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-4 transition-colors ${
                    isCurrent
                      ? 'border-[#2563EB] bg-blue-50/40'
                      : isDone
                        ? 'border-emerald-200 bg-emerald-50/40'
                        : 'border-[#E5E7EB] bg-[#F5F7FB]'
                  }`}
                >
                  <p className="text-xs font-semibold text-[#172033]">
                    {item.title}
                  </p>
                  <p className="mt-1 text-xs text-[#667085]">{item.detail}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Friendly Empty State */}
      {stage === 'idle' && !summary && (
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-8 text-center shadow-[0_1px_2px_rgba(17,24,39,0.04)] space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#F5F7FB] text-[#2563EB]">
            <FileSpreadsheet className="h-6 w-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-base font-semibold text-[#172033]">
              No transaction data uploaded yet.
            </h2>
            <p className="text-sm text-[#667085]">
              Upload a CSV file from your computer or load our sample banking
              dataset to see automatic data cleanup and insights.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
            >
              <FileUp className="h-3.5 w-3.5" />
              <span>Upload Transaction Data</span>
            </button>
            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-medium text-[#172033] hover:bg-[#F5F7FB] cursor-pointer"
            >
              <span>Try Sample Data</span>
            </button>
          </div>
        </div>
      )}

      {/* Import Complete & Summary */}
      {stage === 'complete' && summary && (
        <div className="space-y-6">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-[#16A34A] mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-[#172033]">
                  Import Complete — {summary.fileName}
                </p>
                <p className="text-xs text-[#667085]">
                  Checked {summary.totalRowsRaw} records, fixed{' '}
                  {summary.missingFieldsFixed} incomplete{' '}
                  {summary.missingFieldsFixed === 1 ? 'row' : 'rows'}, and
                  removed {summary.duplicatesRemoved} duplicate{' '}
                  {summary.duplicatesRemoved === 1 ? 'entry' : 'entries'}.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSummaryDetails((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-medium text-[#172033] hover:bg-[#F5F7FB] cursor-pointer"
              >
                <BarChart3 className="h-3.5 w-3.5 text-[#2563EB]" />
                <span>
                  {showSummaryDetails ? 'Hide Data Summary' : 'View Data Summary'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSummary(null);
                  setStage('idle');
                }}
                aria-label="Clear uploaded dataset"
                className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-[#667085] hover:text-[#DC2626] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          {showSummaryDetails && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
                  <p className="text-xs font-medium text-[#667085]">Ready Records</p>
                  <p className="mt-2 text-2xl font-bold tabular-nums text-[#172033]">
                    {summary.cleanRowCount}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
                  <p className="text-xs font-medium text-[#667085]">
                    Total Simulated Volume (PaySim Units)
                  </p>
                  <p className="mt-2 text-2xl font-bold tabular-nums text-[#2563EB]">
                    {formatPaySimValue(summary.totalVolume)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
                  <p className="text-xs font-medium text-[#667085]">Duplicates Removed</p>
                  <p className="mt-2 text-2xl font-bold tabular-nums text-[#172033]">
                    {summary.duplicatesRemoved}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
                  <p className="text-xs font-medium text-[#667085]">Flagged Payments</p>
                  <p className="mt-2 text-2xl font-bold tabular-nums text-[#DC2626]">
                    {summary.flaggedCount}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
                  <h2 className="text-base font-semibold text-[#172033] mb-1">
                    Totals by Payment Type
                  </h2>
                  <p className="text-xs text-[#667085] mb-6">
                    Simulated PaySim volume across cleaned records (original units)
                  </p>
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={summary.typeBreakdown}>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="#E5E7EB"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="type"
                          tick={{ fontSize: 11, fill: '#667085' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fontSize: 11, fill: '#667085' }}
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v) => `${(Number(v ?? 0) / 1000).toFixed(0)}k`}
                        />
                        <Tooltip
                          cursor={{ fill: '#F5F7FB' }}
                          contentStyle={{
                            backgroundColor: '#111827',
                            border: 'none',
                            borderRadius: '10px',
                            color: '#FFFFFF',
                            fontSize: '12px',
                          }}
                          formatter={(value) =>
                            `${formatPaySimValue(Number(value ?? 0))} units`
                          }
                        />
                        <Bar
                          dataKey="volume"
                          name="Total Amount"
                          fill="#2563EB"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={32}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-7 rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(17,24,39,0.04)] overflow-hidden">
                  <div className="border-b border-[#E5E7EB] px-6 py-4 flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-semibold text-[#172033]">
                        Prepared Data Preview
                      </h2>
                      <p className="text-xs text-[#667085]">
                        First {summary.sampleRows.length} cleaned rows ready for
                        review
                      </p>
                    </div>
                    <Search className="h-4 w-4 text-[#667085]" />
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#E5E7EB] bg-[#F5F7FB] text-xs font-medium text-[#667085]">
                          <th className="py-2.5 px-6">Type</th>
                          <th className="py-2.5 px-4">From</th>
                          <th className="py-2.5 px-4">To</th>
                          <th className="py-2.5 px-4 text-right">
                            Amount (Sim. Units)
                          </th>
                          <th className="py-2.5 px-6 text-right">Review</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E7EB] text-xs">
                        {summary.sampleRows.map((row, idx) => (
                          <tr key={idx} className="hover:bg-[#F5F7FB]">
                            <td className="py-3 px-6 font-medium text-[#172033]">
                              {row.type}
                            </td>
                            <td className="py-3 px-4 text-[#667085] tabular-nums">
                              {row.nameOrig}
                            </td>
                            <td className="py-3 px-4 text-[#667085] tabular-nums">
                              {row.nameDest}
                            </td>
                            <td className="py-3 px-4 text-right font-semibold tabular-nums text-[#172033]">
                              {formatPaySimValue(row.amount)}
                            </td>
                            <td className="py-3 px-6 text-right">
                              {row.isFraud === 1 ? (
                                <span className="font-medium text-[#DC2626]">
                                  Flagged
                                </span>
                              ) : (
                                <span className="text-[#16A34A]">Normal</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
