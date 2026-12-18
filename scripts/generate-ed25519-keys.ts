import crypto from 'crypto'

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519')

const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString().trim()
const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString().trim()
const privateEnvValue = privatePem.replace(/\n/g, '\\n')

console.log('=== 1. Add to slack-ei-tools/.env.local (KEEP SECRET!) ===')
console.log(`LICENSE_ED25519_PRIVATE_KEY_PEM="${privateEnvValue}"`)
console.log('')
console.log(
  '=== 2. Paste into slack-ei-electron/src/main/license/licenseVerifier.ts (DEFAULT_LICENSE_PUBLIC_KEY_PEM) ==='
)
console.log(publicPem)
