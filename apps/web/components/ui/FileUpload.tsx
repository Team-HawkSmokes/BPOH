'use client'

import { useId, useRef, useState, type DragEvent } from 'react'
import { CheckCircle2, FileText, UploadCloud, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'
import { IconButton } from './IconButton'

type FileUploadProps = {
  label: string
  /** Allowed extensions, lower case with dot, e.g. ['.pdf', '.docx']. */
  accept: string[]
  maxBytes: number
  /** Currently selected/uploaded file, if any. */
  file?: { name: string; size: number } | null
  onSelect: (file: File) => void
  onRemove?: () => void
  /** Error from the server (e.g. rejected MIME type); client-side checks render their own message. */
  error?: string
  hint?: string
}

/** Checks extension and size before upload; the server re-validates MIME and magic bytes. */
export function validateFile(file: File, accept: string[], maxBytes: number): string | null {
  const ext = file.name.includes('.') ? `.${file.name.split('.').pop()!.toLowerCase()}` : ''
  if (!accept.includes(ext)) return `Unsupported file type. Use ${accept.map((a) => a.slice(1).toUpperCase()).join(', ')}.`
  if (file.size > maxBytes) return `File is too large. Maximum size is ${formatBytes(maxBytes)}.`
  if (file.size === 0) return 'File is empty.'
  return null
}

/** Drop zone + file row (export file-row style). Keyboard: the zone is a labelled file input. */
export function FileUpload({ label, accept, maxBytes, file, onSelect, onRemove, error, hint }: FileUploadProps) {
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const shownError = localError ?? error

  function handle(files: FileList | null) {
    const picked = files?.[0]
    if (!picked) return
    const problem = validateFile(picked, accept, maxBytes)
    setLocalError(problem)
    if (!problem) onSelect(picked)
    if (inputRef.current) inputRef.current.value = ''
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setDragging(false)
    handle(event.dataTransfer.files)
  }

  const describedBy = shownError ? `${id}-error` : `${id}-hint`

  return (
    <div className={cn('field', shownError && 'error-field')}>
      <span className="field-label" id={`${id}-label`}>
        {label}
      </span>
      <label
        className={cn('file-drop', dragging && 'dragging')}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <UploadCloud size={26} aria-hidden="true" />
        <b>Drag and drop or choose a file</b>
        <span id={`${id}-hint`}>
          {hint ?? `${accept.map((a) => a.slice(1).toUpperCase()).join(', ')} · up to ${formatBytes(maxBytes)}`}
        </span>
        <input
          ref={inputRef}
          type="file"
          className="sr-only"
          accept={accept.join(',')}
          aria-labelledby={`${id}-label`}
          aria-describedby={describedBy}
          aria-invalid={shownError ? true : undefined}
          onChange={(e) => handle(e.currentTarget.files)}
        />
      </label>
      {shownError ? (
        <small id={`${id}-error`} className="field-error" role="alert">
          {shownError}
        </small>
      ) : null}
      {file ? (
        <div className="file-row">
          <FileText aria-hidden="true" />
          <div>
            <b>{file.name}</b>
            <span>{formatBytes(file.size)}</span>
          </div>
          <CheckCircle2 className="success-text" aria-label="Ready" />
          {onRemove ? (
            <IconButton label={`Remove ${file.name}`} icon={<X size={18} aria-hidden="true" />} onClick={onRemove} />
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
