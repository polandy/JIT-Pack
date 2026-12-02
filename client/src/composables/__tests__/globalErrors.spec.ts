// @vitest-environment jsdom
// U5: an uncaught error is recorded on the device, logged and said out loud.
import { describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'

import { handleUncaught, installGlobalErrors, type UncaughtErrorSink } from '../globalErrors'

function sink() {
  return {
    record: vi.fn<UncaughtErrorSink['record']>(),
    notify: vi.fn<UncaughtErrorSink['notify']>(),
    log: vi.fn<UncaughtErrorSink['log']>(),
    now: () => 42,
  }
}

describe('an uncaught error (U5)', () => {
  it('is recorded with its time, logged and announced', () => {
    const s = sink()

    handleUncaught(new Error('boom'), s)

    expect(s.record).toHaveBeenCalledWith(
      expect.objectContaining({ at: 42, message: 'Error: boom' }),
    )
    expect(s.log).toHaveBeenCalledTimes(1)
    expect(s.notify).toHaveBeenCalledTimes(1)
  })

  it('is not one when the app cancelled the request itself', () => {
    const s = sink()

    handleUncaught(new DOMException('aborted', 'AbortError'), s)

    expect(s.record).not.toHaveBeenCalled()
    expect(s.notify).not.toHaveBeenCalled()
  })

  it('reaches the sink from Vue’s error handler and from an unhandled rejection', () => {
    const s = sink()
    const app = createApp({})
    const uninstall = installGlobalErrors(app, s)

    app.config.errorHandler!(new Error('render'), null, 'render function')
    const event = new Event('unhandledrejection') as PromiseRejectionEvent
    Object.defineProperty(event, 'reason', { value: new Error('rejected') })
    window.dispatchEvent(event)

    expect(s.record.mock.calls.map(([e]) => e.message)).toEqual([
      'Error: render',
      'Error: rejected',
    ])

    uninstall()
    window.dispatchEvent(event)
    expect(s.record).toHaveBeenCalledTimes(2)
    expect(app.config.errorHandler).toBeUndefined()
  })
})
