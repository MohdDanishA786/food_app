import React from 'react';
import { WORKFLOW_STAGES, formatIstDateTime, formatIstShort } from '../utils/format';

export function CompactTimeline({ currentStatus, events = [] }) {
  const eventByStatus = new Map(events.map((ev) => [ev.status, ev]));

  return (
    <div className="mt-3 rounded-xl border border-stone-100 bg-stone-50/70 p-2.5">
      <div className="grid grid-cols-6 gap-1 text-center">
        {WORKFLOW_STAGES.map((stage, idx) => {
          const ev = eventByStatus.get(stage);
          const done = Boolean(ev);
          const current = stage === currentStatus;
          return (
            <div key={stage} className="flex flex-col items-center">
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                  done
                    ? current
                      ? 'bg-orange-600 text-white ring-2 ring-orange-200'
                      : 'bg-emerald-600 text-white'
                    : 'bg-stone-200 text-stone-500'
                }`}
                title={ev ? `${stage}: ${formatIstShort(ev.occurredAt)}` : `${stage}: Pending`}
              >
                {done ? '✓' : idx + 1}
              </span>
              <span className="mt-1 line-clamp-2 text-[10px] leading-tight text-stone-600">
                {stage}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function StatusTimeline({ currentStatus, nextStatus, events = [] }) {
  const eventByStatus = new Map(events.map((ev) => [ev.status, ev]));

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
        <div>
          <h2 className="text-base font-bold text-stone-900">Live Order Timeline</h2>
          <p className="text-xs text-stone-500">Timestamps displayed in Asia/Kolkata (IST)</p>
        </div>
        {nextStatus ? (
          <div className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-800">
            Next Step: {nextStatus}
          </div>
        ) : (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
            Journey Complete
          </div>
        )}
      </div>

      <ol className="mt-4 space-y-4">
        {WORKFLOW_STAGES.map((stage, idx) => {
          const ev = eventByStatus.get(stage);
          const isCompleted = Boolean(ev);
          const isNext = stage === nextStatus;
          const isCurrent = stage === currentStatus;

          return (
            <li key={stage} className="relative flex items-start gap-3">
              <div className="flex flex-col items-center">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                    isCompleted
                      ? 'bg-emerald-600 text-white'
                      : isNext
                      ? 'border-2 border-orange-500 bg-orange-50 text-orange-700'
                      : 'border border-stone-300 bg-stone-100 text-stone-400'
                  }`}
                >
                  {isCompleted ? '✓' : idx + 1}
                </span>
                {idx < WORKFLOW_STAGES.length - 1 && (
                  <span
                    className={`mt-1 h-6 w-0.5 ${
                      isCompleted ? 'bg-emerald-300' : 'bg-stone-200'
                    }`}
                  />
                )}
              </div>

              <div className="flex-1 pb-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-sm font-semibold ${
                        isCompleted
                          ? 'text-stone-900'
                          : isNext
                          ? 'text-orange-700'
                          : 'text-stone-400'
                      }`}
                    >
                      {stage}
                    </span>
                    {isCurrent && (
                      <span className="rounded bg-stone-900 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                        Current
                      </span>
                    )}
                    {isNext && (
                      <span className="rounded bg-orange-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-orange-800">
                        Up Next
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-medium text-stone-500">
                    {isCompleted ? formatIstDateTime(ev.occurredAt) : 'Pending'}
                  </span>
                </div>
                {isCompleted && (
                  <p className="mt-0.5 text-xs text-stone-500">
                    {ev.note || stage} {ev.actorName ? `• by ${ev.actorName}` : ''}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
