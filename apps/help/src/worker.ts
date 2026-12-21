interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface Env {
  ASSETS: AssetsBinding;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.protocol === 'http:') {
      url.protocol = 'https:';
      return Response.redirect(url, 308);
    }

    const assetResponse = await env.ASSETS.fetch(request);
    const response = new Response(assetResponse.body, assetResponse);

    if (url.pathname.startsWith('/_astro/') && response.ok) {
      response.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    }

    response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');

    return response;
  },
};
