import { NextRequest, NextResponse } from 'next/server';
import { getCloudflareContext } from '@opennextjs/cloudflare';

const defaultBackendUrl =
  process.env.NODE_ENV !== 'production'
    ? 'http://localhost:5000'
    : 'https://traffic-analytics-api.fireup-dist.workers.dev';

const FALLBACK_BACKEND_URL = process.env.BACKEND_INTERNAL_URL || defaultBackendUrl;

async function getBackendFetcher(): Promise<{
  fetcher: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  baseUrl: string;
}> {
  try {
    const ctx = await getCloudflareContext({ async: true });
    const env = ctx?.env as { BACKEND_API?: { fetch: typeof fetch } } | undefined;
    if (env?.BACKEND_API && typeof env.BACKEND_API.fetch === 'function') {
      return {
        fetcher: (input, init) => env.BACKEND_API!.fetch(input, init),
        baseUrl: 'https://traffic-analytics-api.fireup-dist.workers.dev',
      };
    }
  } catch {
    // Running outside Cloudflare Workers (Vercel or local Next.js dev server)
  }

  return {
    fetcher: (input, init) => fetch(input, init),
    baseUrl: FALLBACK_BACKEND_URL,
  };
}

async function proxyRequest(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  try {
    const { path } = await context.params;
    const targetPath = path.join('/');
    const search = request.nextUrl.search;

    const { fetcher, baseUrl } = await getBackendFetcher();
    const targetUrl = `${baseUrl}/api/${targetPath}${search}`;

    const forwardHeaders = new Headers();
    const headerAllowlist = [
      'accept',
      'accept-language',
      'authorization',
      'content-type',
      'cookie',
      'origin',
      'referer',
      'user-agent',
      'x-api-key',
      'x-write-key',
      'x-forwarded-for',
      'cf-connecting-ip',
    ];

    for (const name of headerAllowlist) {
      const val = request.headers.get(name);
      if (val) {
        forwardHeaders.set(name, val);
      }
    }

    const method = request.method.toUpperCase();
    const hasBody = method !== 'GET' && method !== 'HEAD';
    const body = hasBody ? await request.arrayBuffer() : undefined;

    const backendRes = await fetcher(targetUrl, {
      method,
      headers: forwardHeaders,
      body,
      redirect: 'manual',
    });

    const responseHeaders = new Headers();
    const copyHeaders = [
      'content-type',
      'content-disposition',
      'cache-control',
      'location',
      'x-ratelimit-limit',
      'x-ratelimit-remaining',
    ];
    for (const h of copyHeaders) {
      const val = backendRes.headers.get(h);
      if (val) responseHeaders.set(h, val);
    }

    // Preserve all Set-Cookie headers (auth_token, etc.)
    const getSetCookie = (backendRes.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
    if (typeof getSetCookie === 'function') {
      for (const cookieVal of getSetCookie.call(backendRes.headers)) {
        responseHeaders.append('set-cookie', cookieVal);
      }
    } else {
      const singleSetCookie = backendRes.headers.get('set-cookie');
      if (singleSetCookie) {
        responseHeaders.append('set-cookie', singleSetCookie);
      }
    }

    const resBody = method === 'HEAD' ? null : await backendRes.arrayBuffer();
    return new Response(resBody, {
      status: backendRes.status,
      headers: responseHeaders,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown upstream error';
    return new Response(
      JSON.stringify({
        success: false,
        error: `Gagal menghubungi backend API: ${message}`,
      }),
      {
        status: 502,
        headers: { 'content-type': 'application/json' },
      }
    );
  }
}

export const GET = proxyRequest;
export const POST = proxyRequest;
export const PUT = proxyRequest;
export const PATCH = proxyRequest;
export const DELETE = proxyRequest;
export const OPTIONS = proxyRequest;
export const HEAD = proxyRequest;
