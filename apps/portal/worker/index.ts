interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface Env {
  ASSETS: AssetsBinding;
}

const fingerprintedAsset = /^\/assets\/.+-[A-Za-z0-9_-]{8,}\.[a-z0-9]+$/i;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const assetResponse = await env.ASSETS.fetch(request);

    if (!url.pathname.startsWith('/assets/')) {
      return assetResponse;
    }

    const contentType = (assetResponse.headers.get('content-type') ?? '').toLowerCase();
    if (contentType.includes('text/html')) {
      return new Response(request.method === 'HEAD' ? null : 'Not Found', {
        status: 404,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    if (
      (assetResponse.status === 200 || assetResponse.status === 304) &&
      fingerprintedAsset.test(url.pathname)
    ) {
      const response = new Response(
        assetResponse.status === 304 ? null : assetResponse.body,
        assetResponse
      );
      response.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      return response;
    }

    return assetResponse;
  },
};
