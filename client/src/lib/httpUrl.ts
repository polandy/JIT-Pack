/** The schemes an href may carry (C4): anything else is a script door. */
const HTTP_SCHEMES: readonly string[] = ['http:', 'https:']

/** The origin a URL reports when it has none of its own, as a non-special scheme does. */
const OPAQUE_ORIGIN = 'null'

/** Whether `url` is an absolute http(s) address, safe to render as an href whatever device wrote it. */
export function isHttpUrl(url: string | null | undefined): url is string {
  if (!url) return false
  try {
    return HTTP_SCHEMES.includes(new URL(url).protocol)
  } catch {
    return false
  }
}

/** One spelling per instance: origin and path without trailing slashes; a base without a usable origin is only trimmed. */
export function instanceUrl(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, '')
  try {
    const url = new URL(baseUrl)
    // Every opaque origin is the same string, which would make every such instance one.
    if (url.origin === OPAQUE_ORIGIN) return trimmed
    return `${url.origin}${url.pathname}`.replace(/\/+$/, '')
  } catch {
    return trimmed
  }
}
