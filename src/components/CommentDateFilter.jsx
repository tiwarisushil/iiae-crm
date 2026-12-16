import React from 'react';

export const hasCommentDateFilter = ({ period, from, to }) => (
  period === 'custom' ? Boolean(from || to) : Boolean(period)
);

export const commentDateParams = ({ period, from, to }) => {
  if (period !== 'custom') return period ? { remarkPeriod: period } : {};
  return { ...(from ? { remarkFrom: from } : {}), ...(to ? { remarkTo: to } : {}) };
};

const CommentDateFilter = ({ value, onChange }) => {
  const { period = '', from = '', to = '' } = value;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Filter by comment date"
        value={period}
        onChange={(event) => onChange({ ...value, period: event.target.value })}
        className="input-field w-full bg-white py-2 sm:w-auto"
      >
        <option value="">All comment dates</option>
        <option value="today">Comments today</option>
        <option value="yesterday">Comments yesterday</option>
        <option value="custom">Custom comment dates</option>
      </select>
      {period === 'custom' && (
        <>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            From
            <input
              type="date"
              aria-label="Comments from"
              value={from}
              max={to || undefined}
              onChange={(event) => onChange({ ...value, from: event.target.value })}
              className="input-field bg-white py-2"
            />
          </label>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            To
            <input
              type="date"
              aria-label="Comments to"
              value={to}
              min={from || undefined}
              onChange={(event) => onChange({ ...value, to: event.target.value })}
              className="input-field bg-white py-2"
            />
          </label>
        </>
      )}
    </div>
  );
};

export default CommentDateFilter;
