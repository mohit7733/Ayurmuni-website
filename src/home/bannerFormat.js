// Homepage banners are stored on S3 as the original PNG or JPEG. The same key
// also has a WebP and an AVIF at the original pixel size. The page picks one.

const OPTIMIZED = {
  'e9fc58ca15c349aca8eb6bf3cd4d4740.png': [1000, 400],
  '8bb5fe8d3cdd4f61aa860f2048cc8e4b.png': [1000, 400],
  'f8144671262047169c1bfde5393d28df.jpeg': [1024, 500],
};

const AVIF_PROBE =
  'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAABAAEAAQAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgANogQEAwgMg8f8D///8WfhwB8+ErK42A=';

const fileName = (url) => {
  const path = String(url || '').split('?')[0];
  return path.slice(path.lastIndexOf('/') + 1);
};

export const bannerSize = (url) => OPTIMIZED[fileName(url)] || null;

export const supportsWebp = () => {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    return canvas.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    return false;
  }
};

export const detectBannerFormat = () => {
  if (typeof window === 'undefined') return Promise.resolve('png');
  if (window.__AM_IMAGE_FORMAT__) return Promise.resolve(window.__AM_IMAGE_FORMAT__);
  if (window.__AM_IMAGE_FORMAT_PROMISE__) return window.__AM_IMAGE_FORMAT_PROMISE__;
  window.__AM_IMAGE_FORMAT_PROMISE__ = new Promise((resolve) => {
    const finish = (format) => {
      window.__AM_IMAGE_FORMAT__ = format;
      resolve(format);
    };
    const probe = new Image();
    probe.onload = () => finish(probe.width > 0 ? 'avif' : supportsWebp() ? 'webp' : 'png');
    probe.onerror = () => finish(supportsWebp() ? 'webp' : 'png');
    probe.src = AVIF_PROBE;
  });
  return window.__AM_IMAGE_FORMAT_PROMISE__;
};

/** One URL. AVIF, then WebP, then the original file. */
export const deliverBanner = (url, format) => {
  const fmt = format || (typeof window !== 'undefined' ? window.__AM_IMAGE_FORMAT__ : '');
  const size = bannerSize(url);
  if (!url || !size || !fmt || fmt === 'png') return url;
  return String(url).replace(/\.(png|jpe?g)(?=($|\?))/i, fmt === 'avif' ? '.avif' : '.webp');
};
