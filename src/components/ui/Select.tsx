import React, { useId } from 'react';
import { AlertCircle, ChevronDown } from 'lucide-react';
import { cn } from '../../lib/cn';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'children'> {
  label?: string;
  helperText?: string;
  error?: string;
  options: SelectOption[];
  placeholder?: string;
  containerClassName?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    id,
    label,
    helperText,
    error,
    options,
    placeholder,
    className,
    containerClassName,
    disabled,
    ...props
  },
  ref
) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const helperId = `${selectId}-helper`;
  const errorId = `${selectId}-error`;

  return (
    <div className={cn('flex flex-col gap-1.5', containerClassName)}>
      {label && (
        <label
          htmlFor={selectId}
          className="text-sm font-medium text-fg select-none"
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <select
          ref={ref}
          id={selectId}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : helperText ? helperId : undefined}
          className={cn(
            'w-full h-10 appearance-none rounded-lg bg-surface pl-3.5 pr-9 text-sm text-fg shadow-xs',
            'border transition-all duration-150 cursor-pointer',
            'focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary',
            'disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-bg-subtle',
            error
              ? 'border-danger focus:border-danger focus:ring-danger/25'
              : 'border-border hover:border-border-strong',
            className
          )}
          {...props}
        >
          {placeholder && (
            <option value="" disabled className="bg-surface text-fg-placeholder">
              {placeholder}
            </option>
          )}
          {options.map((opt) => (
            <option
              key={opt.value}
              value={opt.value}
              disabled={opt.disabled}
              className="bg-surface text-fg"
            >
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3 w-4 h-4 text-fg-subtle"
          aria-hidden="true"
        />
      </div>
      {error ? (
        <p id={errorId} className="flex items-center gap-1.5 text-xs text-danger-text">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 text-danger" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : helperText ? (
        <p id={helperId} className="text-xs text-fg-subtle">
          {helperText}
        </p>
      ) : null}
    </div>
  );
});
