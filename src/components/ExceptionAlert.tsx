import { AlertCircle, ChevronDown, ChevronUp, X } from 'lucide-react';
import { useState } from 'react';
import {
  getFriendlyExceptionCopy,
  type SerializedException,
} from '../types/ledger.ts';

interface ExceptionAlertProps {
  exception: SerializedException;
  onDismiss?: () => void;
  showTechnicalToggle?: boolean;
}

export function ExceptionAlert({
  exception,
  onDismiss,
  showTechnicalToggle = false,
}: ExceptionAlertProps) {
  const [showTechnical, setShowTechnical] = useState(false);
  const friendly = getFriendlyExceptionCopy(
    exception.exceptionClass,
    exception.context
  );

  return (
    <div
      role="alert"
      className="rounded-xl border border-red-200 bg-white shadow-[0_1px_2px_rgba(17,24,39,0.04)] overflow-hidden"
    >
      <div className="bg-red-50/70 p-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-100 text-[#DC2626] border border-red-200">
              <AlertCircle className="h-4 w-4" />
            </div>
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-semibold text-[#172033]">
                {friendly.title}
              </p>
              <p className="text-sm text-[#172033]">{friendly.message}</p>
              <p className="text-xs text-[#667085]">
                <span className="font-semibold text-[#172033]">Next step:</span>{' '}
                {friendly.tip}
              </p>
            </div>
          </div>

          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Close message"
              className="rounded-lg p-1.5 text-[#667085] hover:bg-red-100 hover:text-[#172033] transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {showTechnicalToggle && (
        <>
          <div className="flex items-center justify-between border-t border-red-100 bg-white px-4 py-2 text-xs">
            <span className="text-[#667085]">
              Handled safely before saving to your account
            </span>
            <button
              type="button"
              onClick={() => setShowTechnical((prev) => !prev)}
              className="inline-flex items-center gap-1 font-medium text-[#2563EB] hover:text-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>
                {showTechnical ? 'Hide technical details' : 'Show technical details'}
              </span>
              {showTechnical ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {showTechnical && (
            <div className="border-t border-[#E5E7EB] bg-[#111827] p-4">
              <pre className="overflow-x-auto text-xs leading-relaxed text-slate-200 tabular-nums">
                {JSON.stringify(
                  {
                    exceptionClass: exception.exceptionClass,
                    errorCode: exception.errorCode,
                    httpStatus: exception.httpStatus,
                    pythonSignature: exception.pythonEquivalent,
                    serverMessage: exception.message,
                    context: exception.context,
                  },
                  null,
                  2
                )}
              </pre>
            </div>
          )}
        </>
      )}
    </div>
  );
}
