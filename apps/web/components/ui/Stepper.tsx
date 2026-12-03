/** Progress line + numbered step labels (export: Apply modal's .progress-line + .modal-steps). */
export function Stepper({ steps, current, label = 'Progress' }: { steps: string[]; current: number; label?: string }) {
  const total = steps.length
  const clamped = Math.min(Math.max(current, 1), total)
  return (
    <div>
      <div
        className="progress-line"
        role="progressbar"
        aria-label={label}
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={clamped}
        aria-valuetext={`Step ${clamped} of ${total}: ${steps[clamped - 1] ?? ''}`}
      >
        <span style={{ width: `${(clamped / total) * 100}%` }} />
      </div>
      <ol className="modal-steps">
        {steps.map((step, i) => (
          <li
            key={step}
            className={i + 1 <= clamped ? 'active' : undefined}
            aria-current={i + 1 === clamped ? 'step' : undefined}
          >
            {i + 1} {step}
          </li>
        ))}
      </ol>
    </div>
  )
}
