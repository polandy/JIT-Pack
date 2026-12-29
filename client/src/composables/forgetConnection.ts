import { confirmDestructive } from '@/composables/shared/confirm'
import { t } from '@/i18n'
import { resetConnection } from '@/mode'
import { releasePush, type PushServerAPI } from '@/notifications/push'

/**
 * FR-19.9: confirm, then forget session, mode and server URL and reload into M19 (M17 and U1).
 * `pushApi` tells the server this device no longer takes push; U1 has no server to tell.
 */
export async function confirmForgetConnection(
  testid: string,
  pushApi?: PushServerAPI,
): Promise<void> {
  const ok = await confirmDestructive({
    header: t('settings.resetConnectionConfirmTitle'),
    message: t('settings.resetConnectionConfirmBody'),
    confirmLabel: t('settings.resetConnection'),
    testid,
  })
  if (!ok) return
  await releasePush(pushApi)
  resetConnection()
}
