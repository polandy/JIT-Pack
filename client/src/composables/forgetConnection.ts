import { confirmDestructive } from '@/composables/shared/confirm'
import { t } from '@/i18n'
import { resetConnection } from '@/mode'

/** FR-19.9: confirm, then forget session, mode and server URL and reload into M19 (M17 and U1). */
export async function confirmForgetConnection(testid: string): Promise<void> {
  const ok = await confirmDestructive({
    header: t('settings.resetConnectionConfirmTitle'),
    message: t('settings.resetConnectionConfirmBody'),
    confirmLabel: t('settings.resetConnection'),
    testid,
  })
  if (ok) resetConnection()
}
