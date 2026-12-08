/** How close to the end (in points) still counts as "reading the newest message". */
export const NEAR_BOTTOM = 96;

/**
 * Whether the list is scrolled to (or near) its end. The chat follows new content only then,
 * so reading older messages is never interrupted by a reply arriving.
 */
export function isNearBottom(m: {
  contentHeight: number;
  offsetY: number;
  viewportHeight: number;
}): boolean {
  return m.contentHeight - (m.offsetY + m.viewportHeight) <= NEAR_BOTTOM;
}
