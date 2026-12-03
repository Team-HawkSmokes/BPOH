import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render } from '@testing-library/react'
import axe from 'axe-core'
import { describe, expect, it } from 'vitest'
import { ToastProvider } from '@/components/ui/Toast'
import { KitPage } from '@/app/ui-kit/KitPage'

const STYLES_DIR = join(__dirname, '..', 'styles')

/** Every [selector, declarations] pair in the component stylesheets (innermost blocks, so @media is handled). */
function cssRules(): Array<{ file: string; selector: string; body: string }> {
  const rules: Array<{ file: string; selector: string; body: string }> = []
  for (const file of readdirSync(STYLES_DIR).filter((f) => f.endsWith('.css'))) {
    const css = readFileSync(join(STYLES_DIR, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      rules.push({ file, selector: m[1]!.trim().replace(/\s+/g, ' '), body: m[2]! })
    }
  }
  return rules
}

const LIME_TEXT = /(^|;|\s)color\s*:\s*(var\(--color-lime\)|#a3e635)\b/i

/**
 * Lime text is only allowed on ink / dark surfaces (BUILD_SPEC §4: never lime text on white).
 * Adding lime text anywhere else must fail this test; extend the list only for dark-background selectors.
 */
const LIME_TEXT_ALLOWED = [
  '.nav a:hover, .nav a[aria-current=\'page\']', // ink background
  '.logo-mark', // ink tile
  '.trust-strip > div svg', // ink strip
  '.trust-strip > a',
  '.primary-metric a, .primary-metric button', // ink metric card
  '.admin-nav nav a:hover, .admin-nav nav a[aria-current=\'page\'], .admin-nav .side-bottom > a:hover, .admin-nav .side-bottom > a[aria-current=\'page\']', // #344b46 on ink nav
  '.pagination a[aria-current=\'page\']', // ink page button
]

describe('design guards', () => {
  it('uses lime text only on dark surfaces', () => {
    const offenders = cssRules()
      .filter((r) => LIME_TEXT.test(r.body))
      .map((r) => r.selector)
      .filter((s) => !LIME_TEXT_ALLOWED.includes(s))
    expect(offenders).toEqual([])
  })

  it('keeps the design tokens from the export', () => {
    const globals = readFileSync(join(__dirname, '..', 'app', 'globals.css'), 'utf8')
    for (const token of [
      '--color-lime: #a3e635',
      '--color-lime-hover: #8fd51f',
      '--color-ink: #122327',
      '--color-action-ink: #152925',
      '--color-muted: #5a6e66',
      '--color-green-text: #527b12',
      '--color-sage-pale: #e4eee3',
      '--color-sage-cool: #9bb0b5',
      '--color-soft-surface: #f1f5f2',
      '--color-canvas: #f3f7f4',
      '--color-line: #d9e3dc',
      '--color-danger: #b94343',
    ]) {
      expect(globals).toContain(token)
    }
  })

  it('renders the UI kit with no axe violations and labelled icon buttons', async () => {
    const { container } = render(
      <ToastProvider>
        <main>
          <KitPage page={1} />
        </main>
      </ToastProvider>,
    )
    const results = await axe.run(container, {
      // jsdom has no layout/canvas, so contrast is checked in the browser run instead.
      rules: { 'color-contrast': { enabled: false } },
    })
    const summary = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
    expect(summary).toEqual([])

    const unlabelled = [...container.querySelectorAll('button, a')].filter(
      (el) => !(el.textContent ?? '').trim() && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby'),
    )
    expect(unlabelled).toEqual([])
  })
})
