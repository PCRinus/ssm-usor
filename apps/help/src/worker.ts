interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface Env {
  ASSETS: AssetsBinding;
}

const fingerprintedAstroAsset = /^\/_astro\/.+\.[A-Za-z0-9_-]{5,}\.[a-z0-9]+$/i;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.protocol === 'http:') {
      url.protocol = 'https:';
      return Response.redirect(url, 308);
    }

    const assetResponse = await env.ASSETS.fetch(request);
    const body =
      assetResponse.status === 204 || assetResponse.status === 304 ? null : assetResponse.body;
    const response = new Response(body, assetResponse);

    if (
      fingerprintedAstroAsset.test(url.pathname) &&
      (response.status === 200 || response.status === 304)
    ) {
      response.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    }

    response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');

    return response;
  },
};
