'use client'

import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/cn'
import { usePreHydrationValue } from '@/lib/use-pre-hydration-value'

type FieldShellProps = {
  id: string
  label: string
  hint?: string
  error?: string
  className?: string
  children: ReactNode
}

/** Label + control + hint/error. Errors replace the hint and are linked via aria-describedby. */
function FieldShell({ id, label, hint, error, className, children }: FieldShellProps) {
  return (
    <div className={cn('field', error && 'error-field', className)}>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      {children}
      {error ? (
        <small id={`${id}-error`} className="field-error">
          {error}
        </small>
      ) : hint ? (
        <small id={`${id}-hint`}>{hint}</small>
      ) : null}
    </div>
  )
}

function describedBy(id: string, error?: string, hint?: string) {
  if (error) return `${id}-error`
  if (hint) return `${id}-hint`
  return undefined
}

type BaseProps = { label: string; hint?: string; error?: string; containerClassName?: string }

export type FieldProps = BaseProps & InputHTMLAttributes<HTMLInputElement>

/** Text input with label, hint and error state (UI kit "Fields & controls"). */
export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field(
  { label, hint, error, containerClassName, id, ...rest },
  ref,
) {
  const autoId = useId()
  const inputId = id ?? autoId
  const inputRef = usePreHydrationValue(rest.value, rest.onChange, ref)
  return (
    <FieldShell id={inputId} label={label} hint={hint} error={error} className={containerClassName}>
      <input
        ref={inputRef}
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(inputId, error, hint)}
        {...rest}
      />
    </FieldShell>
  )
})

export type TextAreaProps = BaseProps & TextareaHTMLAttributes<HTMLTextAreaElement>

export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea(
  { label, hint, error, containerClassName, id, rows = 4, ...rest },
  ref,
) {
  const autoId = useId()
  const inputId = id ?? autoId
  const textareaRef = usePreHydrationValue(rest.value, rest.onChange, ref)
  return (
    <FieldShell id={inputId} label={label} hint={hint} error={error} className={containerClassName}>
      <textarea
        ref={textareaRef}
        id={inputId}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(inputId, error, hint)}
        {...rest}
      />
    </FieldShell>
  )
})

export type SelectOption = { value: string; label: string; disabled?: boolean }
export type SelectProps = BaseProps &
  SelectHTMLAttributes<HTMLSelectElement> & { options: SelectOption[]; placeholder?: string }

/** Native select styled like the kit's field (keeps full keyboard + mobile picker support). */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hint, error, containerClassName, id, options, placeholder, ...rest },
  ref,
) {
  const autoId = useId()
  const inputId = id ?? autoId
  return (
    <FieldShell id={inputId} label={label} hint={hint} error={error} className={containerClassName}>
      <div className="select-wrap">
        <select
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(inputId, error, hint)}
          {...rest}
        >
          {placeholder ? <option value="">{placeholder}</option> : null}
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown size={16} aria-hidden="true" />
      </div>
    </FieldShell>
  )
})

export type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  label: string
  /** Optional trailing count (filter facets). */
  count?: number
}

/** Native checkbox with label and optional facet count (export's filter-group rows). */
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, count, className, ...rest },
  ref,
) {
  return (
    <label className={cn('checkbox-row', className)}>
      <input ref={ref} type="checkbox" {...rest} />
      <span>{label}</span>
      {count !== undefined ? (
        <small>
          {count}
          <span className="sr-only"> results</span>
        </small>
      ) : null}
    </label>
  )
})
