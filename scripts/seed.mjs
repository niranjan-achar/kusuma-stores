import postgres from 'postgres'
import fs from 'node:fs/promises'
if (!process.env.DATABASE_URL) throw Error('Set DATABASE_URL')
const sql = postgres(process.env.DATABASE_URL, {
  ssl: 'verify-full',
  prepare: false,
})
try {
  const data = JSON.parse(await fs.readFile('data/store.json', 'utf8'))
  const rows = await sql.unsafe(
    'insert into boutique.store(id,content) values (1,$1) on conflict do nothing returning id',
    [JSON.stringify(data)],
  )
  console.log(
    rows.length ? 'Starter store installed' : 'Existing store preserved',
  )
} finally {
  await sql.end()
}
