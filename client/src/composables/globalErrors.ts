import type { App } from 'vue'

import { t } from '@/i18n'
import type { NowMs } from '@/lib/clock'
import { diagnosticOf, recordDiagnostic, type DiagnosticEntry } from '@/lib/diagnostics'
import { isOutage } from '@/sync/apiClient'

import { presentToast } from './shared/toast'

/** The test id of the toast an uncaught error raises. */
export const ERROR_TOAST_TESTID = 'error-toast'

/** How long the error toast stays — longer than a confirmation, since it points somewhere. */
export const ERROR_TOAST_DURATION_MS = 5000

/** What an uncaught error is handed to. */
export interface UncaughtErrorSink {
  /** Keeps the entry in the device's diagnostics ring. */
  record: (entry: DiagnosticEntry) => void
  /** Tells the person something did not work. */
  notify: () => void
  /** Keeps the error visible to a developer's console as well. */
  log: (error: unknown) => void
  now: NowMs
}

/** A request the app cancelled itself is not a failure anybody should be shown. */
function isCancellation(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

/** U5: one error no screen caught — recorded, logged and said out loud. */
export function handleUncaught(error: unknown, sink: UncaughtErrorSink): void {
  if (isCancellation(error)) return
  sink.log(error)
  sink.record(diagnosticOf(error, sink.now()))
  // Offline is the sync glyph's and the unreachable banner's to say, not a fault.
  if (!isOutage(error)) sink.notify()
}

/** The toast half of the sink: one at a time, so a burst reads as one failure. */
export function errorToastNotifier(): () => void {
  let showing = false
  return () => {
    if (showing) return
    showing = true
    void presentToast(
      {
        message: t('errors.toast'),
        duration: ERROR_TOAST_DURATION_MS,
        htmlAttributes: { 'data-testid': ERROR_TOAST_TESTID },
      },
      (toast) => void toast.onDidDismiss().then(() => (showing = false)),
    ).catch(() => (showing = false))
  }
}

/** The sink the app runs with: local storage, the toast and the console. */
export function defaultErrorSink(now: NowMs): UncaughtErrorSink {
  return {
    record: (entry) => recordDiagnostic(localStorage, entry),
    notify: errorToastNotifier(),
    log: (error) => console.error(error),
    now,
  }
}

/** Catches Vue's errors and the window's unhandled rejections; returns the uninstaller. */
export function installGlobalErrors(app: App, sink: UncaughtErrorSink): () => void {
  app.config.errorHandler = (error) => handleUncaught(error, sink)
  const onRejection = (event: PromiseRejectionEvent) => handleUncaught(event.reason, sink)
  window.addEventListener('unhandledrejection', onRejection)
  return () => {
    app.config.errorHandler = undefined
    window.removeEventListener('unhandledrejection', onRejection)
  }
}
