import React from 'react';

export default function CustomFieldInputs({
  fields = [],
  module,
  values = {},
  onChange,
  className = ''
}) {
  const activeFields = (Array.isArray(fields) ? fields : [])
    .filter((field) => field?.module === module && field?.enabled)
    .sort((left, right) => Number(left?.order || 0) - Number(right?.order || 0));
  if (!activeFields.length) return null;

  return (
    <div className={`grid gap-3 sm:grid-cols-2 ${className}`}>
      {activeFields.map((field) => (
        <label key={field.id} className="text-sm font-semibold text-slate-700">
          {field.label}{field.required ? ' *' : ''}
          {field.type === 'dropdown' ? (
            <select
              value={values?.[field.id] ?? ''}
              onChange={(event) => onChange(field.id, event.target.value)}
              required={field.required}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              <option value="">নির্বাচন করুন</option>
              {(Array.isArray(field.options) ? field.options : []).map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          ) : (
            <input
              type={['text', 'number', 'date'].includes(field.type) ? field.type : 'text'}
              value={values?.[field.id] ?? ''}
              onChange={(event) => onChange(field.id, event.target.value)}
              required={field.required}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          )}
        </label>
      ))}
    </div>
  );
}
