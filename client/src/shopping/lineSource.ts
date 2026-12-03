/** Where a shopping line comes from, in words — one answer for M6 and M1 (U6). */
import { t } from '@/i18n'
import type { ShoppingLine } from '@/kernel/shoppingSources'

/** lineSource: a line's tag, else its source's heading (FR-31.8/33.3), else the packing list; null if own, untagged. */
export function lineSource(line: ShoppingLine): string | null {
  if (line.tag) return line.tag
  if (line.section) return line.section
  return line.edit ? null : t('shopping.packingList')
}
