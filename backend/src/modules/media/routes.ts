import { Hono } from 'hono';

export type MediaEnv = {
  Bindings: {
    DB?: D1Database;
    MEDIA_BUCKET?: R2Bucket;
  };
};

export const mediaRouter = new Hono<MediaEnv>();

/**
 * Menghasilkan SVG Poster Placeholder modern bergradien khas platform media sosial.
 * Mengembalikan visual elegan 200 OK saat Object Storage R2 belum aktif atau media sedang diproses.
 */
function generateMediaPosterSvg(platform: string, caption?: string): string {
  const isInstagram = platform === 'instagram';
  const isYouTube = platform === 'youtube';

  const bgGradient = isInstagram
    ? `<linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
         <stop offset="0%" stop-color="#4c1d95" />
         <stop offset="40%" stop-color="#831843" />
         <stop offset="80%" stop-color="#9a3412" />
         <stop offset="100%" stop-color="#18181b" />
       </linearGradient>`
    : isYouTube
    ? `<linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
         <stop offset="0%" stop-color="#7f1d1d" />
         <stop offset="60%" stop-color="#18181b" />
         <stop offset="100%" stop-color="#09090b" />
       </linearGradient>`
    : `<linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
         <stop offset="0%" stop-color="#312e81" />
         <stop offset="60%" stop-color="#18181b" />
         <stop offset="100%" stop-color="#09090b" />
       </linearGradient>`;

  const icon = isInstagram
    ? `<rect x="170" y="210" width="60" height="60" rx="16" fill="none" stroke="white" stroke-width="4" opacity="0.9"/>
       <circle cx="200" cy="240" r="15" fill="none" stroke="white" stroke-width="4" opacity="0.9"/>
       <circle cx="218" cy="222" r="3.5" fill="white" opacity="0.9"/>`
    : isYouTube
    ? `<rect x="165" y="215" width="70" height="50" rx="12" fill="#ef4444" opacity="0.95"/>
       <polygon points="196,230 210,240 196,250" fill="white"/>`
    : `<rect x="170" y="215" width="60" height="50" rx="10" fill="none" stroke="white" stroke-width="4" opacity="0.9"/>
       <polygon points="195,230 210,240 195,250" fill="white" opacity="0.9"/>`;

  const platformTitle = isInstagram ? 'Instagram' : isYouTube ? 'YouTube' : 'Social Media';

  const cleanCaption = (caption || '')
    .slice(0, 70)
    .replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c] || c));

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 533" width="100%" height="100%">
  <defs>
    ${bgGradient}
    <linearGradient id="overlay" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="rgba(0,0,0,0.15)" />
      <stop offset="60%" stop-color="rgba(0,0,0,0.4)" />
      <stop offset="100%" stop-color="rgba(0,0,0,0.85)" />
    </linearGradient>
  </defs>
  <rect width="400" height="533" fill="url(#bg)"/>
  <rect width="400" height="533" fill="url(#overlay)"/>
  
  <circle cx="200" cy="240" r="110" fill="none" stroke="rgba(255,255,255,0.04)" stroke-width="2"/>
  <circle cx="200" cy="240" r="70" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="1.5"/>
  
  <g filter="drop-shadow(0px 8px 16px rgba(0,0,0,0.4))">
    ${icon}
  </g>
  
  <rect x="24" y="24" width="110" height="26" rx="6" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.2)" stroke-width="1"/>
  <text x="79" y="41" fill="#f4f4f5" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="11" font-weight="600" text-anchor="middle" letter-spacing="0.5">${platformTitle}</text>
  
  ${cleanCaption ? `
  <text x="24" y="460" fill="#e4e4e7" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="12" font-style="italic" opacity="0.85">
    ${cleanCaption.length > 40 ? cleanCaption.slice(0, 38) + '...' : cleanCaption}
  </text>` : ''}
  <text x="24" y="490" fill="#a1a1aa" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="10" font-weight="500" letter-spacing="0.8">MEDIA PRATINJAU</text>
</svg>`;
}

/**
 * GET /api/media/thumbnails/*
 * Menyajikan thumbnail gambar permanen langsung dari Cloudflare R2
 * Dilengkapi kemampuan Just-In-Time (JIT) Mirroring: jika gambar belum ada di R2,
 * Worker mengunduh dari URL eksternal sekali, menyimpannya ke R2, dan menyajikannya seketika.
 * Jika R2 belum aktif, secara cerdas menyajikan SVG Poster Placeholder (200 OK) atau CDN langsung.
 */
mediaRouter.get('/thumbnails/*', async (c) => {
  const fullPath = c.req.path;
  const rawKey = fullPath.replace(/^\/api\/media\/thumbnails\//, '');
  if (!rawKey) {
    return c.text('Path thumbnail tidak valid', 400);
  }

  // Normalisasi defensif: bersihkan awalan 'thumbnails/' duplikat (misal 'thumbnails/thumbnails/...')
  const decodedRaw = decodeURIComponent(rawKey);
  const cleanFilename = decodedRaw.replace(/^(thumbnails\/)+/, '');
  const key = `thumbnails/${cleanFilename}`;

  // 1. Jika Cloudflare R2 MEDIA_BUCKET telah terpasang, layani langsung dari Object Storage
  if (c.env.MEDIA_BUCKET) {
    try {
      let object = await c.env.MEDIA_BUCKET.get(key);

      // Just-In-Time (JIT) Mirroring: Jika file belum ada di R2, coba ambil dari sumber eksternal
      if (!object && c.env.DB) {
        const cleanKey = cleanFilename.replace(/\.[a-zA-Z0-9]+$/, '');
        const parts = cleanKey.split('_');
        const platform = parts[0];
        const platformPostId = parts.slice(1).join('_');

        if (platform && platformPostId) {
          const post: any = await c.env.DB.prepare(
            `SELECT thumbnail_url FROM social_posts WHERE platform_post_id = ? OR id = ? LIMIT 1;`
          ).bind(platformPostId, platformPostId).first();

          if (post && post.thumbnail_url && post.thumbnail_url.startsWith('http')) {
            try {
              const controller = new AbortController();
              const timeoutId = setTimeout(() => controller.abort(), 7000);
              const fetchRes = await fetch(post.thumbnail_url, {
                signal: controller.signal,
                headers: {
                  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                },
              });
              clearTimeout(timeoutId);

              if (fetchRes.ok) {
                const contentType = fetchRes.headers.get('content-type') || 'image/jpeg';
                const buffer = await fetchRes.arrayBuffer();

                if (buffer.byteLength > 500) {
                  await c.env.MEDIA_BUCKET.put(key, buffer, {
                    httpMetadata: {
                      contentType: contentType.includes('image') ? contentType : 'image/jpeg',
                      cacheControl: 'public, max-age=31536000, immutable',
                    },
                    customMetadata: {
                      platform,
                      platformPostId,
                      mirroredAt: new Date().toISOString(),
                      mode: 'JIT_ON_DEMAND',
                    },
                  });

                  // Update kolom thumbnail_url di database agar menunjuk ke R2 permanen
                  const publicThumbnailPath = `/api/media/thumbnails/${platform}_${platformPostId}.jpg`;
                  await c.env.DB.prepare(
                    `UPDATE social_posts SET thumbnail_url = ? WHERE platform_post_id = ? OR id = ?;`
                  ).bind(publicThumbnailPath, platformPostId, platformPostId).run();

                  object = await c.env.MEDIA_BUCKET.get(key);
                }
              }
            } catch (jitErr: any) {
              console.warn('[JIT Mirror Notice]:', jitErr.message);
            }
          }
        }
      }

      if (object) {
        const headers = new Headers();
        object.writeHttpMetadata(headers);
        headers.set('etag', object.httpEtag);
        headers.set('Cache-Control', 'public, max-age=31536000, immutable');
        if (!headers.get('content-type')) {
          headers.set('content-type', 'image/jpeg');
        }
        return new Response(object.body, { headers });
      }
    } catch (err: any) {
      console.warn('[R2 Media Read Notice]:', err.message);
    }
  }

  // 2. Fallback Graceful: Saat R2 belum aktif atau objek belum ter-mirror
  // Untuk YouTube: Thumbnail HQ selalu dapat diakses dari CDN YouTube tanpa kedaluwarsa
  if (cleanFilename.startsWith('youtube_')) {
    const videoId = cleanFilename.replace(/^youtube_/, '').replace(/\.[a-zA-Z0-9]+$/, '');
    if (videoId) {
      return c.redirect(`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, 302);
    }
  }

  // Untuk Instagram atau platform lain: Sajikan SVG Poster Placeholder elegan berstatus 200 OK
  let detectedPlatform = 'instagram';
  let captionText = '';

  if (cleanFilename.startsWith('tiktok_')) detectedPlatform = 'tiktok';
  else if (cleanFilename.startsWith('youtube_')) detectedPlatform = 'youtube';

  if (c.env.DB) {
    try {
      const cleanKey = cleanFilename.replace(/\.[a-zA-Z0-9]+$/, '');
      const parts = cleanKey.split('_');
      const platformPart = parts[0];
      const platformPostId = parts.slice(1).join('_');

      if (platformPostId) {
        const post: any = await c.env.DB.prepare(
          `SELECT platform, title_or_caption FROM social_posts WHERE platform_post_id = ? OR id = ? LIMIT 1;`
        ).bind(platformPostId, platformPostId).first();

        if (post) {
          if (post.platform) detectedPlatform = post.platform;
          if (post.title_or_caption) captionText = post.title_or_caption;
        }
      }
    } catch {}
  }

  const svgContent = generateMediaPosterSvg(detectedPlatform, captionText);
  return new Response(svgContent, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=86400, stale-while-revalidate=3600',
    },
  });
});
