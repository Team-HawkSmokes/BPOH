/**
 * Runs the production build the way it is deployed: the `output: 'standalone'` server, not
 * `next start` (which Next.js does not support with standalone output).
 *
 * `next build` leaves static assets out of the standalone folder (a CDN or the Dockerfile normally
 * provides them), so this copies `.next/static` and `public/` next to `server.js` first. Settings
 * come from the environment, plus `apps/web/.env.local` when present (local runs and CI).
 *
 *   pnpm --filter @remotebpo/web build && pnpm --filter @remotebpo/web start
 */
import { spawn } from 'node:child_process'
import { cpSync, existsSync, lstatSync, readdirSync, readlinkSync, statSync, symlinkSync, unlinkSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const webDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const standaloneDir = join(webDir, '.next', 'standalone', 'apps', 'web')
const server = join(standaloneDir, 'server.js')

if (!existsSync(server)) {
  process.stderr.write(`No standalone build at ${server}. Run "pnpm --filter @remotebpo/web build" first.\n`)
  process.exit(1)
}

cpSync(join(webDir, '.next', 'static'), join(standaloneDir, '.next', 'static'), { recursive: true })
if (existsSync(join(webDir, 'public'))) cpSync(join(webDir, 'public'), join(standaloneDir, 'public'), { recursive: true })

/**
 * On Windows, Next.js can write a link to a package folder in the standalone node_modules as a
 * file symlink (it links before the folder is copied). Node cannot stat those, so the server fails
 * to start with EPERM. Recreate them as directory junctions, which need no extra privileges.
 */
function repairDirectoryLinks(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isSymbolicLink()) {
      try {
        statSync(path)
      } catch (error) {
        const target = resolve(dir, readlinkSync(path))
        // Leave a dangling link for the next build to regenerate.
        if (!existsSync(target)) continue
        if (error.code !== 'EPERM') throw error
        if (lstatSync(target).isDirectory()) {
          unlinkSync(path)
          symlinkSync(target, path, 'junction')
        }
      }
    } else if (entry.isDirectory()) {
      repairDirectoryLinks(path)
    }
  }
}
if (process.platform === 'win32') repairDirectoryLinks(join(webDir, '.next', 'standalone', 'node_modules'))

const envFile = join(webDir, '.env.local')
const child = spawn(process.execPath, [...(existsSync(envFile) ? [`--env-file=${envFile}`] : []), server], {
  cwd: standaloneDir,
  stdio: 'inherit',
  // server.js binds to HOSTNAME. Shells often export HOSTNAME as the machine name, so it is not inherited.
  env: { ...process.env, PORT: process.env.PORT ?? '3000', HOSTNAME: process.env.WEB_HOST ?? 'localhost' },
})

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal))
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)))
