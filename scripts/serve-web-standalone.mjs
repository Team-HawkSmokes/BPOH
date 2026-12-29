/**
 * Serves the web app from its Next.js standalone bundle, the same way the web Dockerfile does:
 * repair the bundle, copy the runtime assets into `.next/standalone`, then run `server.js`.
 *
 * Used as the Playwright `webServer` command because `next start` does not work with
 * `output: 'standalone'`. Run `pnpm build` first.
 */
import { copyFileSync, cpSync, existsSync, lstatSync, readlinkSync, readdirSync, statSync, symlinkSync, unlinkSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const webDir = join(root, 'apps', 'web')
const standaloneDir = join(webDir, '.next', 'standalone', 'apps', 'web')
const server = join(standaloneDir, 'server.js')
const tracedModules = join(webDir, '.next', 'standalone', 'node_modules')

/**
 * `next build` recreates the pnpm symlinks of the traced `node_modules` on Windows, and some of
 * them end up as *file* symlinks pointing at directories. Windows then refuses to traverse them
 * (`EPERM` on stat) and the server dies during bootstrap. Recreate those as directory junctions.
 */
function repairSymlinks(dir) {
  if (!existsSync(dir)) return 0
  let fixed = 0
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const entryPath = join(current, entry.name)
      if (entry.isDirectory()) {
        walk(entryPath)
        continue
      }
      if (!entry.isSymbolicLink()) continue
      try {
        statSync(entryPath) // Traversable as-is (file link to file, dir link to dir).
        continue
      } catch {
        // Broken or file-link-to-directory: fall through and rebuild it.
      }
      let target
      try {
        target = resolve(current, readlinkSync(entryPath))
        statSync(target)
      } catch {
        continue // Unresolvable link: leave it for `next build` to regenerate.
      }
      unlinkSync(entryPath)
      if (statSync(target).isDirectory()) symlinkSync(target, entryPath, 'junction')
      else copyFileSync(target, entryPath)
      fixed += 1
    }
  }
  walk(dir)
  return fixed
}

if (!existsSync(server)) {
  console.error(`Standalone server not found at ${server}. Run \`pnpm build\` first.`)
  process.exit(1)
}

const repaired = repairSymlinks(tracedModules)
if (repaired > 0) console.log(`Repaired ${repaired} symlink(s) in the standalone bundle.`)

// Next.js leaves these out of the standalone bundle; the Dockerfile copies them the same way.
cpSync(join(webDir, '.next', 'static'), join(standaloneDir, '.next', 'static'), { recursive: true })
if (existsSync(join(webDir, 'public'))) {
  cpSync(join(webDir, 'public'), join(standaloneDir, 'public'), { recursive: true })
}

const child = spawn(process.execPath, [server], {
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'production', PORT: process.env.PORT ?? '3000' },
})
child.on('exit', (code) => process.exit(code ?? 0))
