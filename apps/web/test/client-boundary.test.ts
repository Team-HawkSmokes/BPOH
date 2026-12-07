// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * A server component can render a component from a 'use client' module, but calling one of its plain
 * functions throws at request time ("Attempted to call formatDate() from the server"). The type
 * checker cannot see this, so this test checks every import from a client module in a server module:
 * only components (PascalCase) and types may cross the boundary.
 */
const ROOT = join(__dirname, '..')
const DIRS = ['app', 'components', 'lib']

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path)
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : []
  })
}

const isClient = (source: string) => /^\s*(['"])use client\1/.test(source)

function resolveImport(from: string, specifier: string): string | null {
  const base = specifier.startsWith('@/') ? join(ROOT, specifier.slice(2)) : specifier.startsWith('.') ? join(from, '..', specifier) : null
  if (!base) return null
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  }
  return null
}

describe('server/client boundary', () => {
  it('server modules import only components and types from client modules', () => {
    const files = DIRS.flatMap((dir) => sourceFiles(join(ROOT, dir)))
    const problems: string[] = []
    for (const file of files) {
      const source = readFileSync(file, 'utf8')
      if (isClient(source)) continue
      for (const match of source.matchAll(/^import\s+(type\s+)?\{([^}]*)\}\s+from\s+'([^']+)'/gm)) {
        if (match[1]) continue
        const target = resolveImport(file, match[3]!)
        if (!target || !isClient(readFileSync(target, 'utf8'))) continue
        const values = match[2]!
          .split(',')
          .map((name) => name.trim())
          .filter((name) => name && !name.startsWith('type '))
          .map((name) => name.split(/\s+as\s+/)[0]!)
        for (const name of values.filter((n) => !/^[A-Z]/.test(n))) {
          problems.push(`${relative(ROOT, file)} imports ${name} from client module ${relative(ROOT, target)}`)
        }
      }
    }
    expect(problems).toEqual([])
  })
})
