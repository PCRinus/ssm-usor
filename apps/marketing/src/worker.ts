interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface Env {
  ASSETS: AssetsBinding;
  SEARCH_INDEXING?: string;
}

function robotsTxt(indexable: boolean, origin: string): string {
  return indexable
    ? `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap-index.xml\n`
    : 'User-agent: *\nDisallow: /\n';
}

// Assets answer a missing trailing slash with a temporary 307; search engines should treat
// the slashed address as the page's only address.
function permanentSlashRedirect(response: Response, url: URL): Response | undefined {
  if (response.status !== 307) return undefined;
  const location = response.headers.get('location');
  if (!location) return undefined;
  const target = new URL(location, url);
  if (target.origin !== url.origin || target.pathname !== `${url.pathname}/`) return undefined;
  return new Response(null, { status: 308, headers: response.headers });
}

function withSecurityHeaders(response: Response): Response {
  const secured = new Response(response.body, response);
  secured.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  secured.headers.set('X-Content-Type-Options', 'nosniff');
  secured.headers.set('X-Frame-Options', 'DENY');
  secured.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  secured.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  return secured;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.hostname.startsWith('www.')) {
      url.hostname = url.hostname.slice('www.'.length);
      url.protocol = 'https:';
      return withSecurityHeaders(Response.redirect(url, 308));
    }

    if (url.protocol === 'http:') {
      url.protocol = 'https:';
      return withSecurityHeaders(Response.redirect(url, 308));
    }

    // Only a deployment that opts in is indexed, so non-prod and previews stay out of search.
    const indexable = env.SEARCH_INDEXING === 'allow';

    if (url.pathname === '/robots.txt') {
      return withSecurityHeaders(
        new Response(robotsTxt(indexable, url.origin), {
          headers: { 'content-type': 'text/plain; charset=utf-8' },
        })
      );
    }

    const assetResponse = await env.ASSETS.fetch(request);
    const response = withSecurityHeaders(
      permanentSlashRedirect(assetResponse, url) ?? assetResponse
    );

    // Static assets serve .txt as bare text/plain, and llms.txt is Romanian.
    if (response.headers.get('content-type') === 'text/plain') {
      response.headers.set('content-type', 'text/plain; charset=utf-8');
    }

    // Astro names every file under /_astro/ by its content hash, so a cached copy never goes stale.
    if (url.pathname.startsWith('/_astro/') && response.ok) {
      response.headers.set('cache-control', 'public, max-age=31536000, immutable');
    }

    if (!indexable) {
      response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    }

    return response;
  },
};
