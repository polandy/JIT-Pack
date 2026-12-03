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
