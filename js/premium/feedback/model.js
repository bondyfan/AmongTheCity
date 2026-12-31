export const titleLimit = 80;
export const descriptionLimit = 600;
export const isCategory = value => value === 'idea' || value === 'bug';

// Only plain text. Keep account identifiers and contact addresses out of
// the two public fields, even if a player pastes them into a bug report.
function clean(value, max) {
  if (typeof value !== 'string' || value.length > max) return '';
  const text = value.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (text.length > max || !/[\p{L}\p{N}]/u.test(text) ||
      /[@\p{Cc}\p{Cf}\p{Cs}]|p[a-f0-9]{32}|[a-f0-9]{64}/iu.test(text)) return '';
  return text;
}

export function proposal({ category, title, description }) {
  if (!isCategory(category)) return null;
  title = clean(title, titleLimit);
  description = clean(description, descriptionLimit);
  if (title.length < 3 || description.length < 5) return null;
  return { category, title, description };
}
