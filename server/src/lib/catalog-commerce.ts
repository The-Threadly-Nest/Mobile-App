import { BadRequestError } from "../utils/errors";
type Catalog = { id: string; name: string; imageUrl: string; priceFrom: number | null; sizes: string[]; colors: string[]; fulfillmentType: string };
type Requested = { catalogItemId: string; quantity: number; selectedSize: string; selectedColor: string };

/** Compare selections independent of line ordering/splitting, not mutable prices. */
export function catalogOrderSignature(value: unknown): string | null {
  if (!Array.isArray(value) || !value.length || value.length > 50) return null;
  const grouped = new Map<string, number>();
  for (const item of value) {
    if (!item || typeof item !== "object" || typeof item.catalogItemId !== "string" || !Number.isInteger(item.quantity) || item.quantity < 1) return null;
    const key = JSON.stringify([item.catalogItemId, item.selectedSize || "", item.selectedColor || ""]);
    const quantity = (grouped.get(key) || 0) + item.quantity;
    if (quantity > 20) return null;
    grouped.set(key, quantity);
  }
  return JSON.stringify([...grouped].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
}

export function validateCatalogOffering(item: { fulfillmentType: string; priceFrom: number | null; sizes: string[] }) {
  if (item.fulfillmentType === "ready_to_wear" && (!item.priceFrom || item.priceFrom <= 0 || !item.sizes.length)) throw new BadRequestError("Ready-for-pickup clothes need a price and at least one available size.");
}
export function prepareCatalogOrder(catalog: Catalog[], requested: Requested[]) {
  const byId = new Map(catalog.map(item => [item.id, item]));
  let total = 0;
  const items = requested.map(line => {
    const item = byId.get(line.catalogItemId);
    if (!item) throw new BadRequestError("An item is no longer available from this fashion house. Please refresh your cart.");
    if (item.fulfillmentType !== "ready_to_wear") throw new BadRequestError(`${item.name} is custom fit. Book a measurement appointment instead.`);
    validateCatalogOffering(item);
    if (!item.sizes.includes(line.selectedSize)) throw new BadRequestError(`Choose an available size for ${item.name}.`);
    if (item.colors.length ? !item.colors.includes(line.selectedColor) : Boolean(line.selectedColor)) throw new BadRequestError(`Choose an available colour for ${item.name}.`);
    total += item.priceFrom! * line.quantity;
    if (!Number.isSafeInteger(total) || total > 2147483647) throw new BadRequestError("This order total is too large. Please split it into smaller orders.");
    return { catalogItemId: item.id, name: item.name, imageUrl: item.imageUrl, unitPrice: item.priceFrom!, quantity: line.quantity, selectedSize: line.selectedSize, selectedColor: line.selectedColor };
  });
  return { total, items, itemName: items.map(item => `${item.quantity} × ${item.name} (${[item.selectedSize, item.selectedColor].filter(Boolean).join(", ")})`).join("; ") };
}
