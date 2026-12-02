// U5: the last errors no screen caught, kept on the device until someone copies them.

/** The storage key of the ring buffer. */
export const DIAGNOSTICS_KEY = 'jitpack_diagnostics'

/** How many entries the ring keeps; the oldest goes first. */
export const DIAGNOSTICS_LIMIT = 20

/** How much of a stack trace an entry keeps — enough to name the place, not a page of frames. */
export const DIAGNOSTIC_STACK_CHARS = 800

/** One error no screen caught. */
export interface DiagnosticEntry {
  /** When, on the injected clock. */
  at: number
  message: string
  stack: string | null
}

/** What a copied report names besides the entries. */
export interface DiagnosticContext {
  version: string
  commit: string
  mode: string
  userAgent: string
}

function isEntry(value: unknown): value is DiagnosticEntry {
  return typeof (value as DiagnosticEntry | null)?.at === 'number'
}

/** Reads the ring; a missing or unreadable value is an empty one, and a stray entry is dropped. */
export function readDiagnostics(storage: Pick<Storage, 'getItem'>): DiagnosticEntry[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(DIAGNOSTICS_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isEntry) : []
  } catch {
    return []
  }
}

/** The entry an arbitrary thrown value becomes. */
export function diagnosticOf(error: unknown, at: number): DiagnosticEntry {
  if (error instanceof Error) {
    return {
      at,
      message: `${error.name}: ${error.message}`,
      stack: error.stack ? error.stack.slice(0, DIAGNOSTIC_STACK_CHARS) : null,
    }
  }
  return { at, message: String(error), stack: null }
}

/** Appends one entry, oldest out first; a refusing storage loses it rather than throw again. */
export function recordDiagnostic(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  entry: DiagnosticEntry,
): void {
  const ring = [...readDiagnostics(storage), entry].slice(-DIAGNOSTICS_LIMIT)
  try {
    storage.setItem(DIAGNOSTICS_KEY, JSON.stringify(ring))
  } catch {
    // Nothing better to do with an error about recording an error.
  }
}

/** The text "copy diagnostics" puts on the clipboard: the build, the mode, then the entries, newest first. */
export function formatDiagnostics(entries: DiagnosticEntry[], context: DiagnosticContext): string {
  const head = [
    `JIT-Pack ${context.version} (${context.commit})`,
    `mode: ${context.mode}`,
    `agent: ${context.userAgent}`,
  ]
  const body = [...entries]
    .reverse()
    .map((e) => [new Date(e.at).toISOString(), e.message, e.stack ?? ''].filter(Boolean).join('\n'))
  return [...head, '', ...body].join('\n')
}
