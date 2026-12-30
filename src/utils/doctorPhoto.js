/** Return a usable doctor photo URL, or '' when the value means there is no photo. */
export function cleanDoctorPhoto(value) {
  let raw = value;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    raw = raw.media_url || raw.url || raw.uri || raw.image_url || raw.file_url || raw.path || '';
  }
  if (typeof raw !== 'string') return '';
  const uri = raw.trim();
  if (!uri) return '';
  const lower = uri.toLowerCase();
  if (
    lower === 'null' ||
    lower === 'undefined' ||
    lower.endsWith('/null') ||
    lower.endsWith('/undefined') ||
    lower.includes('example.com') ||
    lower.includes('placeholder') ||
    lower.includes('picsum.photos')
  ) {
    return '';
  }
  return uri;
}
