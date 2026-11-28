type ReferenceItem = { name: string; imageUrl: string; quantity: number; size: string; color: string; description: string };
const record = (value: unknown): Record<string, unknown> | null => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";

/** Saved order/booking information only; never infer a garment from its name. */
export function buildOrderReference(items: unknown, booking: { catalogSnapshot: unknown; styleNotes: string | null; preferredDate: Date; preferredTime: string; catalogItem?: { name: string; imageUrl: string } | null } | null) {
  const snapshot = record(booking?.catalogSnapshot);
  const sources = Array.isArray(items) && items.length ? items : snapshot ? [snapshot] : booking?.catalogItem ? [booking.catalogItem] : [];
  const referenceItems: ReferenceItem[] = sources.flatMap(value => {
    const item = record(value);
    if (!item) return [];
    return [{ name: text(item.name) || "Garment reference", imageUrl: text(item.imageUrl),
      quantity: typeof item.quantity === "number" && Number.isInteger(item.quantity) && item.quantity > 0 ? item.quantity : 1,
      size: text(item.selectedSize), color: text(item.selectedColor), description: text(item.description) }];
  });
  return { items: referenceItems, notes: booking?.styleNotes || "", fittingDate: booking?.preferredDate ?? null, fittingTime: booking?.preferredTime || "" };
}
