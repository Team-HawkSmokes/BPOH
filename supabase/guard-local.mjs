// Runs before `supabase db reset` (see `pnpm db:reset`): refuses to continue unless the Supabase CLI
// targets the LOCAL Docker stack. The seed creates @remotebpo.test accounts with a published
// password, so it must never reach a hosted database. seed.sql has its own in-database guard too.

import { execSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const root = new URL('../', import.meta.url)

if (existsSync(new URL('supabase/.temp/project-ref', root))) {
  console.error('Refusing: this checkout is linked to a hosted Supabase project (supabase/.temp/project-ref).')
  console.error('Seed data is local-only. Run `pnpm exec supabase unlink` first.')
  process.exit(1)
}

let status
try {
  const out = execSync('pnpm exec supabase status -o json', {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    cwd: root,
  })
  status = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1))
} catch {
  console.error('Local Supabase is not running. Start it with `pnpm db:start`.')
  process.exit(1)
}

for (const key of ['API_URL', 'DB_URL']) {
  const host = status[key] ? new URL(status[key]).hostname : ''
  if (host !== '127.0.0.1' && host !== 'localhost') {
    console.error(`Refusing: ${key} does not point at the local stack.`)
    process.exit(1)
  }
}

console.log('Local Supabase stack confirmed.')
