/** The schemes an href may carry (C4): anything else is a script door. */
const HTTP_SCHEMES: readonly string[] = ['http:', 'https:']

/** Whether `url` is an absolute http(s) address, safe to render as an href whatever device wrote it. */
export function isHttpUrl(url: string | null | undefined): url is string {
  if (!url) return false
  try {
    return HTTP_SCHEMES.includes(new URL(url).protocol)
  } catch {
    return false
  }
}

/** One spelling per instance: the URL's origin and path without trailing slashes; an unparseable base is only trimmed. */
export function instanceUrl(baseUrl: string): string {
  try {
    const url = new URL(baseUrl)
    return `${url.origin}${url.pathname}`.replace(/\/+$/, '')
  } catch {
    return baseUrl.replace(/\/+$/, '')
  }
}
