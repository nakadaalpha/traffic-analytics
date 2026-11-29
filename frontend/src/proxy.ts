import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Next.js Edge Proxy untuk proteksi rute server-side instan (Defense-in-Depth).
 * Mencegah browser yang belum terautentikasi mengunduh bundle JavaScript / HTML /dashboard.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const authToken = request.cookies.get('auth_token')?.value;

  // 1. Proteksi Rute Private: /dashboard/* dan /profile/*
  if (pathname.startsWith('/dashboard') || pathname.startsWith('/profile')) {
    if (!authToken) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('from', pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  // 2. Proteksi Rute Tamu: /login, /register, dan /forgot-password
  // Jika pengguna sudah memiliki token sesi aktif, langsung alihkan ke /dashboard
  if (pathname === '/login' || pathname === '/register' || pathname === '/forgot-password') {
    if (authToken) {
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/profile/:path*',
    '/login',
    '/register',
    '/forgot-password',
  ],
};
