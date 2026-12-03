/**
 * Helper to safely load, rasterize, and measure images from URLs or Base64 data URIs
 * for consistent rendering in PDF (jsPDF) and Word (docx).
 */

export interface LoadedImageResult {
  dataUrl: string;
  width: number;
  height: number;
  format: 'PNG' | 'JPEG';
}

/**
 * Loads an image from a URL, data URI, or blob URI, measures its natural dimensions,
 * and ensures it is in a format suitable for PDF/DOCX embedding.
 */
export async function loadImageData(src: string): Promise<LoadedImageResult | null> {
  if (!src || typeof src !== 'string') return null;

  const trimmedSrc = src.trim();
  if (!trimmedSrc) return null;

  // If in a non-browser environment (Node / SSR test)
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    if (trimmedSrc.startsWith('data:image/')) {
      const isJpeg = trimmedSrc.startsWith('data:image/jpeg') || trimmedSrc.startsWith('data:image/jpg');
      return {
        dataUrl: trimmedSrc,
        width: 800,
        height: 600,
        format: isJpeg ? 'JPEG' : 'PNG',
      };
    }
    return null;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    const timer = setTimeout(() => {
      // Timeout fallback after 4 seconds if remote image hangs
      if (trimmedSrc.startsWith('data:image/')) {
        const isJpeg = trimmedSrc.startsWith('data:image/jpeg') || trimmedSrc.startsWith('data:image/jpg');
        resolve({
          dataUrl: trimmedSrc,
          width: img.naturalWidth || 800,
          height: img.naturalHeight || 600,
          format: isJpeg ? 'JPEG' : 'PNG',
        });
      } else {
        resolve(null);
      }
    }, 4000);

    img.onload = () => {
      clearTimeout(timer);
      try {
        const width = img.naturalWidth || img.width || 600;
        const height = img.naturalHeight || img.height || 400;

        // If it's already a clean PNG or JPEG data URL, return directly
        if (
          trimmedSrc.startsWith('data:image/png;base64,') ||
          trimmedSrc.startsWith('data:image/jpeg;base64,') ||
          trimmedSrc.startsWith('data:image/jpg;base64,')
        ) {
          const isJpeg = trimmedSrc.startsWith('data:image/jpeg') || trimmedSrc.startsWith('data:image/jpg');
          resolve({
            dataUrl: trimmedSrc,
            width,
            height,
            format: isJpeg ? 'JPEG' : 'PNG',
          });
          return;
        }

        // For SVG data URLs, remote URLs, or other formats (webp, etc.), draw to canvas
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          const pngDataUrl = canvas.toDataURL('image/png');
          resolve({
            dataUrl: pngDataUrl,
            width,
            height,
            format: 'PNG',
          });
          return;
        }

        resolve({
          dataUrl: trimmedSrc,
          width,
          height,
          format: 'PNG',
        });
      } catch (err) {
        console.warn('Canvas rasterization error in loadImageData:', err);
        if (trimmedSrc.startsWith('data:image/')) {
          const isJpeg = trimmedSrc.startsWith('data:image/jpeg') || trimmedSrc.startsWith('data:image/jpg');
          resolve({
            dataUrl: trimmedSrc,
            width: img.naturalWidth || 600,
            height: img.naturalHeight || 400,
            format: isJpeg ? 'JPEG' : 'PNG',
          });
        } else {
          resolve(null);
        }
      }
    };

    img.onerror = () => {
      clearTimeout(timer);
      console.warn('Failed to load image for document export:', trimmedSrc.slice(0, 100));
      // If it's a data url, return it anyway as fallback
      if (trimmedSrc.startsWith('data:image/')) {
        const isJpeg = trimmedSrc.startsWith('data:image/jpeg') || trimmedSrc.startsWith('data:image/jpg');
        resolve({
          dataUrl: trimmedSrc,
          width: 800,
          height: 600,
          format: isJpeg ? 'JPEG' : 'PNG',
        });
      } else {
        resolve(null);
      }
    };

    img.src = trimmedSrc;
  });
}

/**
 * Extracts image metadata from HTML tags such as <img src="..." alt="..." />
 */
export function extractImageInfoFromHtml(html: string): { src: string; alt?: string; title?: string } | null {
  if (!html || typeof html !== 'string') return null;
  const match = html.match(/<img[^>]+src=["']([^"']+)["'][^>]*>/i);
  if (!match || !match[1]) return null;

  const src = match[1];
  const altMatch = html.match(/alt=["']([^"']*)["']/i);
  const titleMatch = html.match(/title=["']([^"']*)["']/i);

  return {
    src,
    alt: altMatch ? altMatch[1] : undefined,
    title: titleMatch ? titleMatch[1] : undefined,
  };
}

/**
 * Checks if a token is or contains an image
 */
export function extractImageInfoFromToken(token: any): { src: string; alt?: string; title?: string } | null {
  if (!token) return null;

  if (token.type === 'image' && token.href) {
    return {
      src: token.href,
      alt: token.text || undefined,
      title: token.title || undefined,
    };
  }

  if (token.type === 'html' && token.text) {
    return extractImageInfoFromHtml(token.text);
  }

  if (token.type === 'paragraph') {
    if (token.tokens && Array.isArray(token.tokens)) {
      for (const sub of token.tokens) {
        if (sub.type === 'image' && sub.href) {
          return {
            src: sub.href,
            alt: sub.text || undefined,
            title: sub.title || undefined,
          };
        }
      }
    }
    // Check raw text for markdown image pattern ![alt](src "title")
    if (token.raw) {
      const mdImgMatch = token.raw.match(/^!\[(.*?)\]\((.*?)(?:\s+"(.*?)")?\)$/);
      if (mdImgMatch && mdImgMatch[2]) {
        return {
          src: mdImgMatch[2].trim(),
          alt: mdImgMatch[1] || undefined,
          title: mdImgMatch[3] || undefined,
        };
      }
      // Or HTML image inside paragraph
      const htmlImg = extractImageInfoFromHtml(token.raw);
      if (htmlImg) return htmlImg;
    }
  }

  return null;
}
