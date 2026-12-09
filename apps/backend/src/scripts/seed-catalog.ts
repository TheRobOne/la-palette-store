/**
 * Idempotent catalog import: replaces the `test-` sample products with the
 * catalog from ./data/catalog.ts. Run after `seed` (needs its sales channel):
 *
 *   npx medusa exec ./src/scripts/seed-catalog.ts
 *
 * Not part of `predeploy` — run it by hand against the target database.
 */
import type { ExecArgs } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils"
import {
  createProductCategoriesWorkflow,
  createProductsWorkflow,
  deleteProductCategoriesWorkflow,
  deleteProductsWorkflow,
  updateProductCategoriesWorkflow,
  updateProductsWorkflow,
} from "@medusajs/medusa/core-flows"
import { revalidateStorefront } from "../lib/storefront-revalidation"
import { CATERING_MODULE } from "../modules/catering"
import type CateringModuleService from "../modules/catering/service"
import {
  CATALOG_CATEGORIES,
  CATALOG_PRODUCTS,
  CATALOG_SOURCE,
} from "./data/catalog"

const SALES_CHANNEL_NAME = "Sklep internetowy"
/** Old handle → new handle: the category is renamed in place, products stay. */
const RENAMED_CATEGORIES: Record<string, string> = {
  "przerwy-kawowe": "przerwa-kawowa",
}
/** Old handle → handle its products move to; the old category is then deleted. */
const MERGED_CATEGORIES: Record<string, string> = {
  bowle: "dania-obiadowe",
  desery: "boxy-slodkie",
}
const PLACEHOLDER_COUNT = 6

export default async function seedCatalog({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const cateringModuleService: CateringModuleService = container.resolve(
    CATERING_MODULE
  )
  const backendUrl = process.env.MEDUSA_BACKEND_URL || "http://localhost:9000"

  const { data: salesChannels } = await query.graph({
    entity: "sales_channel",
    fields: ["id"],
    filters: { name: SALES_CHANNEL_NAME },
  })
  const { data: shippingProfiles } = await query.graph({
    entity: "shipping_profile",
    fields: ["id"],
  })
  if (!salesChannels[0] || !shippingProfiles[0]) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Sales channel or shipping profile missing — run the seed script first"
    )
  }
  const salesChannelId = salesChannels[0].id
  const shippingProfileId = shippingProfiles[0].id

  // --- Remove `test-` sample products (catering info cascades via link) ---
  const { data: products } = await query.graph({
    entity: "product",
    fields: ["id", "handle"],
  })
  const samples = products.filter((p) => p.handle?.startsWith("test-"))
  if (samples.length > 0) {
    await deleteProductsWorkflow(container).run({
      input: { ids: samples.map((p) => p.id) },
    })
    logger.info(`Removed ${samples.length} sample products.`)
  }

  // --- Categories --------------------------------------------------------
  const findCategory = async (handle: string) => {
    const { data } = await query.graph({
      entity: "product_category",
      fields: ["id", "rank"],
      filters: { handle },
    })
    return data[0]
  }

  for (const [from, to] of Object.entries(RENAMED_CATEGORIES)) {
    const old = await findCategory(from)
    if (!old || (await findCategory(to))) {
      continue
    }
    const target = CATALOG_CATEGORIES.find((c) => c.handle === to)
    await updateProductCategoriesWorkflow(container).run({
      input: {
        selector: { id: old.id },
        update: { handle: to, ...(target && { name: target.name }) },
      },
    })
    logger.info(`Renamed category "${from}" to "${to}".`)
  }

  const categoryIds: Record<string, string> = {}
  for (const category of CATALOG_CATEGORIES) {
    const existing = await findCategory(category.handle)
    if (existing) {
      categoryIds[category.handle] = existing.id
      continue
    }
    const { result } = await createProductCategoriesWorkflow(container).run({
      input: {
        product_categories: [
          {
            name: category.name,
            handle: category.handle,
            is_active: category.is_active,
          },
        ],
      },
    })
    categoryIds[category.handle] = result[0].id
    logger.info(`Created category "${category.name}".`)
  }

  for (const [from, to] of Object.entries(MERGED_CATEGORIES)) {
    const { data: merged } = await query.graph({
      entity: "product_category",
      fields: ["id", "products.id", "products.categories.id"],
      filters: { handle: from },
    })
    if (!merged[0]) {
      continue
    }
    const oldId = merged[0].id
    const products = (merged[0].products ?? []).filter((p) => !!p)
    if (products.length > 0) {
      await updateProductsWorkflow(container).run({
        input: {
          products: products.map((p) => {
            const kept = (p.categories ?? [])
              .map((c) => c?.id)
              .filter((id): id is string => !!id && id !== oldId)
            return {
              id: p.id,
              category_ids: [...new Set([...kept, categoryIds[to]])],
            }
          }),
        },
      })
    }
    await deleteProductCategoriesWorkflow(container).run({ input: [oldId] })
    logger.info(
      `Moved ${products.length} products from "${from}" to "${to}" and removed "${from}".`
    )
  }

  // Ranks follow the catalog order; Medusa shifts the siblings on each update.
  for (const [rank, category] of CATALOG_CATEGORIES.entries()) {
    const current = await findCategory(category.handle)
    if (current && current.rank !== rank) {
      await updateProductCategoriesWorkflow(container).run({
        input: { selector: { id: current.id }, update: { rank } },
      })
    }
  }

  // --- Products with catering info ---------------------------------------
  let created = 0
  for (const [index, item] of CATALOG_PRODUCTS.entries()) {
    const { data: existing } = await query.graph({
      entity: "product",
      fields: ["id"],
      filters: { handle: item.handle },
    })
    if (existing[0]) {
      continue
    }

    const image = `${backendUrl}/static/placeholders/${(index % PLACEHOLDER_COUNT) + 1}.svg`
    const { result } = await createProductsWorkflow(container).run({
      input: {
        products: [
          {
            title: item.title,
            subtitle: item.subtitle ?? undefined,
            handle: item.handle,
            description: item.description,
            status: ProductStatus.PUBLISHED,
            category_ids: [categoryIds[item.category]],
            shipping_profile_id: shippingProfileId,
            thumbnail: image,
            images: [{ url: image }],
            metadata: { source: CATALOG_SOURCE },
            options: [{ title: "Wersja", values: ["Standard"] }],
            variants: [
              {
                title: "Standard",
                manage_inventory: false,
                options: { Wersja: "Standard" },
                prices: [{ amount: item.price, currency_code: "pln" }],
              },
            ],
            sales_channels: [{ id: salesChannelId }],
          },
        ],
      },
    })

    const info = await cateringModuleService.createCateringProductInfos({
      min_quantity: item.min_quantity,
      quantity_step: 1,
      pricing_unit: item.pricing_unit,
      ingredients: item.ingredients,
      allergens: [],
      dietary_tags: item.dietary_tags,
    })
    await link.create({
      [Modules.PRODUCT]: { product_id: result[0].id },
      [CATERING_MODULE]: { catering_product_info_id: info.id },
    })
    created++
  }

  logger.info(
    `Catalog import finished: ${created} created, ${CATALOG_PRODUCTS.length - created} already present.`
  )

  // `medusa exec` exits right after this function, before the subscriber's
  // batched revalidation fires, so tell the storefront explicitly.
  await revalidateStorefront(["products", "categories"], { logger })
}
