export type ImagePermission =
  | "affiliate_feed" // licensed via affiliate network product feed
  | "aggregator" // licensed via aggregator API terms (e.g. Channel3)
  | "owned" // DRESSVO-produced or owned asset
  | "none"; // provenance unknown — DO NOT RENDER

export const VALID_IMAGE_PERMISSIONS = new Set<ImagePermission>([
  "affiliate_feed",
  "aggregator",
  "owned",
  "none",
]);

const DISPLAYABLE = new Set<ImagePermission>([
  "affiliate_feed",
  "aggregator",
  "owned",
]);

export function normalizeImagePermission(
  raw: unknown
): ImagePermission {
  if (typeof raw !== "string") return "none";
  const value = raw.trim().toLowerCase() as ImagePermission;
  return VALID_IMAGE_PERMISSIONS.has(value) ? value : "none";
}

export function isImageDisplayable(
  permission: ImagePermission | null | undefined,
  imageUrl: string | null | undefined
): boolean {
  if (!imageUrl || !imageUrl.trim()) return false;
  if (!permission || permission === "none") return false;
  return DISPLAYABLE.has(permission);
}
