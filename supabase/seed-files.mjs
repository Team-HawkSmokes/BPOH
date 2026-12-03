// Uploads the files that supabase/seed.sql references (candidate resumes and company
// verification documents) into the LOCAL Supabase storage buckets, so seeded paths resolve.
// Idempotent (x-upsert). Run after `supabase db reset`; `pnpm db:reset` does both.
//
// Reads the local API URL and service-role key from `supabase status`; nothing is hard-coded
// and the key never leaves this process. Refuses to run against a non-local URL.

import { execSync } from 'node:child_process'

function localStatus() {
  const out = execSync('pnpm exec supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  const json = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1))
  const apiUrl = json.API_URL
  const serviceKey = json.SERVICE_ROLE_KEY
  if (!apiUrl || !serviceKey) throw new Error('Local Supabase is not running. Start it with `pnpm db:start`.')
  const host = new URL(apiUrl).hostname
  if (host !== '127.0.0.1' && host !== 'localhost') throw new Error(`Refusing to seed files on non-local host ${host}`)
  return { apiUrl, serviceKey }
}

/** Builds a small, valid single-page PDF containing the given lines of text. */
function makePdf(lines) {
  const esc = (s) => s.replace(/[\\()]/g, (c) => `\\${c}`)
  const text = lines
    .map((line, i) => `BT /F1 ${i === 0 ? 18 : 12} Tf 72 ${740 - i * 24} Td (${esc(line)}) Tj ET`)
    .join('\n')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(text, 'latin1')} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let body = '%PDF-1.4\n'
  const offsets = []
  objects.forEach((obj, i) => {
    offsets.push(Buffer.byteLength(body, 'latin1'))
    body += `${i + 1} 0 obj\n${obj}\nendobj\n`
  })
  const xref = Buffer.byteLength(body, 'latin1')
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  body += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(body, 'latin1')
}

async function main() {
  const { apiUrl, serviceKey } = localStatus()
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }

  async function rest(path) {
    const res = await fetch(`${apiUrl}/rest/v1/${path}`, { headers })
    if (!res.ok) throw new Error(`GET ${path} failed: ${res.status} ${await res.text()}`)
    return res.json()
  }

  async function upload(bucket, objectPath, pdf) {
    const res = await fetch(`${apiUrl}/storage/v1/object/${bucket}/${objectPath}`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/pdf', 'x-upsert': 'true' },
      body: pdf,
    })
    if (!res.ok) throw new Error(`Upload ${bucket}/${objectPath} failed: ${res.status} ${await res.text()}`)
  }

  const candidates = await rest(
    'candidate_profiles?select=resume_path,headline,profiles(full_name)&resume_path=not.is.null',
  )
  for (const c of candidates) {
    await upload(
      'resumes',
      c.resume_path,
      makePdf([c.profiles?.full_name ?? 'Candidate', c.headline ?? '', 'Sample resume for local development only.']),
    )
  }

  const verifications = await rest('company_verifications?select=documents,companies(name)')
  let docs = 0
  for (const v of verifications) {
    for (const d of v.documents) {
      await upload(
        'verification_docs',
        d.path,
        makePdf([v.companies?.name ?? 'Company', 'Business registration certificate', 'Sample document for local development only.']),
      )
      docs += 1
    }
  }

  console.log(`Seeded storage: ${candidates.length} resumes, ${docs} verification documents.`)
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
