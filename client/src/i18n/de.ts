/** The German catalogue in its parts (ADR-079), fetched once German is chosen (A5). */
import { de } from './messages/de'
import { mealsDe } from '@/meals/i18n/de'
import { plannerDe } from '@/planner/i18n/de'
import { shoppingDe } from '@/shopping/i18n/de'
import type { EN_PARTS } from './index'

export const DE_PARTS: {
  [part in keyof typeof EN_PARTS]: Record<keyof (typeof EN_PARTS)[part], string>
} = {
  kernel: de,
  planner: plannerDe,
  shopping: shoppingDe,
  meals: mealsDe,
}
