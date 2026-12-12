/**
 * The only places lesson images may load from. Checked on the server when a lesson
 * picks an image, and again in the browser before drawing it, so a tampered lesson
 * can't make the board load something from elsewhere. Keep in step with the CSP in next.config.ts.
 */
export const IMAGE_HOSTS = ['upload.wikimedia.org', 'api.openverse.org'];
/** Plus any subdomain of these (Flickr serves Openverse images from farmN/live.staticflickr.com). */
export const IMAGE_HOST_SUFFIXES = ['.staticflickr.com'];

export function allowedImage(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && (IMAGE_HOSTS.includes(u.hostname) || IMAGE_HOST_SUFFIXES.some((x) => u.hostname.endsWith(x)));
  } catch { return false; }
}

/** Links shown to people (image source pages): http(s) only, so no javascript: links. */
export function safeLink(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : undefined;
  } catch { return undefined; }
}
