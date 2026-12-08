import { act, useState } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Field, TextArea } from '../Field'

/** A small form whose submit reports the field values held in React state. */
function Form({ onSubmit }: { onSubmit: (values: { email: string; note: string }) => void }) {
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('')
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit({ email, note })
      }}
    >
      <Field label="Email address" value={email} onChange={(e) => setEmail(e.target.value)} />
      <TextArea label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
      <button type="submit">Send</button>
    </form>
  )
}

describe('fields edited before hydration', () => {
  it('keep the text typed (or autofilled) into server-rendered HTML before React hydrated', async () => {
    const submitted: Array<{ email: string; note: string }> = []
    const onSubmit = (values: { email: string; note: string }) => void submitted.push(values)
    const container = document.createElement('div')
    container.innerHTML = renderToString(<Form onSubmit={onSubmit} />)
    document.body.appendChild(container)

    // The visitor types before the JavaScript has loaded: no React handler sees these edits.
    container.querySelector('input')!.value = 'candidate@example.test'
    container.querySelector('textarea')!.value = 'Available from Monday'

    let root: ReturnType<typeof hydrateRoot> | undefined
    await act(async () => {
      root = hydrateRoot(container, <Form onSubmit={onSubmit} />)
    })
    await act(async () => {
      container.querySelector('button')!.click()
    })

    expect(submitted).toEqual([{ email: 'candidate@example.test', note: 'Available from Monday' }])
    expect(container.querySelector('input')!.value).toBe('candidate@example.test')
    act(() => root!.unmount())
    container.remove()
  })
})
