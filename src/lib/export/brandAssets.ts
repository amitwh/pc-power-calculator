/**
 * Browser-only loaders for the images the PDF/HTML reports embed.
 *
 * The logo is bundled inline (a data URL) rather than fetched: exports must
 * keep the logo even when offline, before the service worker has cached the
 * asset, or when a fetch is blocked. The watermark and QR still load at
 * export time because they are larger and only needed for rich reports.
 */
import logoDataUrl from '@/assets/logo-report.png?inline';

const WATERMARK_URL = '/brand/watermark.png';

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function fetchAsDataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    return await blobToDataUrl(await response.blob());
  } catch {
    return null;
  }
}

/** The report logo, printed at the top of every page. */
export async function loadBrandLogo(): Promise<string | null> {
  return logoDataUrl;
}

/**
 * The pre-rotated, very faint watermark. A PNG rather than rotated text:
 * react-pdf's transform pivot shifted rotated text partly off the page.
 */
export async function loadBrandWatermark(): Promise<string | null> {
  return fetchAsDataUrl(WATERMARK_URL);
}

/** A 512 px QR encoding the build's share URL, as a PNG data URL. */
export async function makeQrDataUrl(url: string): Promise<string> {
  const { toDataURL } = await import('qrcode');
  return toDataURL(url, { margin: 1, width: 512, errorCorrectionLevel: 'M' });
}
