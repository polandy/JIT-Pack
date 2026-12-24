import {
  REVIEW_EMPTY_NO_CHANGE,
  REVIEW_EMPTY_NO_GROUP,
  REVIEW_EMPTY_NO_VERDICTS,
  type ReviewEmptyReason,
} from '@/domain/review'
import { t, type MessageKey } from '@/i18n'

const MESSAGE: Record<ReviewEmptyReason, MessageKey> = {
  [REVIEW_EMPTY_NO_VERDICTS]: 'review.empty',
  [REVIEW_EMPTY_NO_GROUP]: 'review.emptyNoGroup',
  [REVIEW_EMPTY_NO_CHANGE]: 'review.emptyNoChange',
}

/** The sentence for an empty review, shared by M14 and M4's closing card. */
export function reviewEmptyText(reason: ReviewEmptyReason): string {
  return t(MESSAGE[reason])
}
