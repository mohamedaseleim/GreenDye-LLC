const maskIdentifier = (
  value,
  visibleCount
) => {
  const normalized =
    String(value || '').trim();

  if (!normalized) {
    return undefined;
  }

  const visible = Math.max(
    0,
    Number(visibleCount) || 0
  );

  if (normalized.length <= visible) {
    return '*'.repeat(
      normalized.length
    );
  }

  return (
    '*'.repeat(
      normalized.length - visible
    )
    + normalized.slice(-visible)
  );
};

module.exports = maskIdentifier;
