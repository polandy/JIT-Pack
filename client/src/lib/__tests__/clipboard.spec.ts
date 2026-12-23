// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { canReadClipboard, copyText, readClipboardText } from '../clipboard'

// FR-23.7: the token is readable once, and copying it is a convenience on top
// of showing it. Every path here has to answer rather than throw, because the
// surface decides what to say from the answer.

afterEach(() => {
  vi.unstubAllGlobals()
})

function stubClipboard(writeText: (s: string) => Promise<void>) {
  vi.stubGlobal('navigator', { clipboard: { writeText } })
}

/** A browser's `execCommand('copy')`: it raises the copy event, then answers. */
function stubCopyCommand(written: string[] = []) {
  const exec = vi.fn(() => {
    const clipboardData = { setData: (_type: string, text: string) => void written.push(text) }
    document.dispatchEvent(
      Object.assign(new Event('copy', { cancelable: true }), { clipboardData }),
    )
    return true
  })
  Object.defineProperty(document, 'execCommand', { value: exec, configurable: true })
  return exec
}

describe('copyText', () => {
  it('uses the clipboard API when the browser offers one', async () => {
    const written: string[] = []
    stubClipboard(async (s) => {
      written.push(s)
    })

    expect(await copyText('jwt.header.payload')).toBe(true)
    expect(written).toEqual(['jwt.header.payload'])
  })

  it('falls back when the clipboard API refuses, rather than reporting failure', async () => {
    stubClipboard(async () => {
      throw new Error('permission denied')
    })
    const exec = stubCopyCommand()

    expect(await copyText('token')).toBe(true)
    expect(exec).toHaveBeenCalledWith('copy')
  })

  it('falls back when there is no clipboard API at all', async () => {
    vi.stubGlobal('navigator', {})
    const written: string[] = []
    stubCopyCommand(written)

    expect(await copyText('token')).toBe(true)
    expect(written).toEqual(['token'])
  })

  // A sheet's focus trap can leave nothing selected while the command still answers true.
  it('reports false where the command answers true and no copy happened', async () => {
    vi.stubGlobal('navigator', {})
    Object.defineProperty(document, 'execCommand', { value: () => true, configurable: true })

    expect(await copyText('token')).toBe(false)
  })

  it('selects inside the open sheet, which keeps the focus to itself', async () => {
    vi.stubGlobal('navigator', {})
    const sheet = document.createElement('ion-modal')
    sheet.classList.add('show-modal')
    document.body.appendChild(sheet)
    let host: Element | null | undefined
    Object.defineProperty(document, 'execCommand', {
      value: () => {
        host = document.querySelector('textarea')?.parentElement
        return false
      },
      configurable: true,
    })

    await copyText('token')

    expect(host).toBe(sheet)
    sheet.remove()
  })

  it('reports false when nothing worked, and leaves no element behind', async () => {
    vi.stubGlobal('navigator', {})
    Object.defineProperty(document, 'execCommand', {
      value: () => {
        throw new Error('unsupported')
      },
      configurable: true,
    })

    expect(await copyText('token')).toBe(false)
    // The textarea the fallback needs must not survive the attempt — it
    // holds the token.
    expect(document.querySelectorAll('textarea')).toHaveLength(0)
  })
})

// FR-29.18: a pasted connection link. The paste button exists only where the
// page may read the clipboard, and a refusal answers null, never a throw.
describe('readClipboardText', () => {
  it('reads the text the clipboard holds', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { readText: async () => 'https://a.sbbmobile.ch/s/x' },
    })
    expect(canReadClipboard()).toBe(true)
    expect(await readClipboardText()).toBe('https://a.sbbmobile.ch/s/x')
  })

  it.each([
    ['refused', { readText: async () => Promise.reject(new Error('denied')) }],
    ['empty', { readText: async () => '  ' }],
  ])('answers null when the clipboard is %s', async (_name, clipboard) => {
    vi.stubGlobal('navigator', { clipboard })
    expect(await readClipboardText()).toBeNull()
  })

  it('offers nothing without the clipboard API (a page over plain http)', async () => {
    vi.stubGlobal('navigator', {})
    expect(canReadClipboard()).toBe(false)
    expect(await readClipboardText()).toBeNull()
  })
})
