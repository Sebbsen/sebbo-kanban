export const CARD_COVER_TYPES = [
  "image/avif",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export function isCardCoverType(contentType: string) {
  return CARD_COVER_TYPES.some((type) => type === contentType);
}
