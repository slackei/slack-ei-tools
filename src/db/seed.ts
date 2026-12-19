import { config } from 'dotenv'
import { appReleasesTable, getDb } from './index'

config({ path: ['.env.local', '.env'] })

async function main() {
  const db = getDb()
  const initialRelease = {
    version: '1.0.0',
    publishedAt: new Date('2026-12-18T00:00:00.000Z'),
    minRequiredEdition: 'free',
    releaseNotes: 'Initial Thread EI 1.0.0 release (Free / Basic / Pro editions).'
  }

  await db
    .insert(appReleasesTable)
    .values(initialRelease)
    .onConflictDoNothing({ target: appReleasesTable.version })

  console.log('Seeded initial app_releases record:', initialRelease.version)
  process.exit(0)
}

main().catch((err) => {
  console.error('Failed to seed database:', err)
  process.exit(1)
})
