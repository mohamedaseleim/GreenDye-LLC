// Returns `value` only when it is a same-site path such as
// "/request-consultation?service=x". Anything else falls back:
// full URLs, protocol-relative "//host" paths, backslashes, control
// characters (e.g. "/\n/host", which browsers resolve off-site) and any
// path whose resolved origin is not this site.
export const safeNextPath = (value, fallback = '/dashboard') => {
  if (typeof value !== 'string') return fallback;
  if (!value.startsWith('/') || value.startsWith('//')) return fallback;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F\\]/.test(value)) return fallback;

  try {
    const origin = window.location.origin;
    const url = new URL(value, origin);
    if (url.origin !== origin) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch (error) {
    return fallback;
  }
};
