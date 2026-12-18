import { config } from 'dotenv'
import Stripe from 'stripe'

config({ path: ['.env.local', '.env'] })

interface PriceSpec {
  envVar: string
  code: string
  productName: string
  productDescription: string
  unitAmountCents: number
}

const PRICE_SPECS: PriceSpec[] = [
  {
    envVar: 'STRIPE_PRICE_BASIC',
    code: 'slack_ei_basic_perpetual',
    productName: 'Slack EI — Basic License',
    productDescription: 'Perpetual Basic desktop license (1 active device seat + 1 year free updates).',
    unitAmountCents: 2900
  },
  {
    envVar: 'STRIPE_PRICE_PRO',
    code: 'slack_ei_pro_perpetual',
    productName: 'Slack EI — Pro License',
    productDescription: 'Perpetual Pro desktop license (1 active device seat + 1 year free updates).',
    unitAmountCents: 7900
  },
  {
    envVar: 'STRIPE_PRICE_UPGRADE_BASIC_TO_PRO',
    code: 'slack_ei_upgrade_basic_to_pro',
    productName: 'Slack EI — Basic to Pro Upgrade',
    productDescription: 'In-place upgrade from Slack EI Basic to Pro (+1 year updates extension).',
    unitAmountCents: 5000
  },
  {
    envVar: 'STRIPE_PRICE_RENEW_BASIC_1Y',
    code: 'slack_ei_renew_basic_1y',
    productName: 'Slack EI — Basic +1 Year Updates Renewal',
    productDescription: 'Extends Slack EI Basic free updates window by 1 year.',
    unitAmountCents: 1500
  },
  {
    envVar: 'STRIPE_PRICE_RENEW_PRO_1Y',
    code: 'slack_ei_renew_pro_1y',
    productName: 'Slack EI — Pro +1 Year Updates Renewal',
    productDescription: 'Extends Slack EI Pro free updates window by 1 year.',
    unitAmountCents: 3900
  }
]

async function main() {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim()
  if (!secretKey) {
    console.error('Error: STRIPE_SECRET_KEY is not set in .env.local or environment.')
    process.exit(1)
  }
  if (!secretKey.startsWith('sk_test_')) {
    console.error(
      'Error: Refusing to run setup-stripe-test against a non-test key (expected sk_test_...).'
    )
    process.exit(1)
  }

  const stripe = new Stripe(secretKey, { typescript: true })
  const existingProducts = await stripe.products.list({ active: true, limit: 100 })
  const existingPrices = await stripe.prices.list({ active: true, type: 'one_time', limit: 100 })

  const outputEnvLines: string[] = []

  for (const spec of PRICE_SPECS) {
    let product = existingProducts.data.find((p) => p.metadata?.slack_ei_code === spec.code)
    if (!product) {
      product = await stripe.products.create({
        name: spec.productName,
        description: spec.productDescription,
        metadata: { slack_ei_code: spec.code }
      })
      console.log(`Created product: ${spec.productName} (${product.id})`)
    } else {
      console.log(`Reusing product: ${spec.productName} (${product.id})`)
    }

    let price = existingPrices.data.find(
      (pr) =>
        pr.product === product.id &&
        pr.currency === 'usd' &&
        pr.unit_amount === spec.unitAmountCents &&
        pr.type === 'one_time'
    )
    if (!price) {
      price = await stripe.prices.create({
        product: product.id,
        currency: 'usd',
        unit_amount: spec.unitAmountCents,
        nickname: spec.productName,
        metadata: { slack_ei_code: spec.code }
      })
      console.log(`  Created price: ${price.id} ($${(spec.unitAmountCents / 100).toFixed(2)})`)
    } else {
      console.log(`  Reusing price: ${price.id} ($${(spec.unitAmountCents / 100).toFixed(2)})`)
    }

    outputEnvLines.push(`${spec.envVar}="${price.id}"`)
  }

  console.log('\n=== Copy these into .env.local and Vercel Environment Variables ===')
  for (const line of outputEnvLines) {
    console.log(line)
  }
}

main().catch((err) => {
  console.error('Failed to set up Stripe Test prices:', err)
  process.exit(1)
})
