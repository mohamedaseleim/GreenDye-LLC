// Returns `value` only when it is a same-site path such as
// "/request-consultation?service=x"; anything else (full URLs,
// protocol-relative "//host" paths, backslashes) falls back.
export const safeNextPath = (value, fallback = '/dashboard') => {
  if (typeof value !== 'string') return fallback;
  if (!value.startsWith('/') || value.startsWith('//')) return fallback;
  if (value.includes('\\')) return fallback;
  return value;
};
