/** @type {import('next').NextConfig} */

// Static headers applied to every response (nonce-less, non-sensitive headers).
// The Content-Security-Policy header is injected per-request in middleware.ts
// where a per-request nonce is generated and embedded in script-src.
const securityHeaders = [
  // DENY embedding in all iframes — portal/admin don't need framing
  { key: 'X-Frame-Options', value: 'DENY' },
  // Block MIME-type sniffing
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Referrer policy
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Minimal permissions policy
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  // HSTS — 2 years with preload (submit at https://hstspreload.org once stable)
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
]

const nextConfig = {
  // node-unrar-js carga su .wasm con una ruta relativa a su propio archivo --
  // si webpack lo empaqueta junto con la ruta, esa ruta se rompe. Se deja
  // como paquete externo para que se cargue tal cual desde node_modules, y se
  // fuerza a incluir el .wasm en el trace de Vercel (el tracer automático no
  // lo detecta porque unrar.js arma el path del archivo en tiempo de
  // ejecución en vez de con un require() o import() literal).
  experimental: {
    serverComponentsExternalPackages: ['node-unrar-js'],
    outputFileTracingIncludes: {
      '/api/comercial/padron-agip': ['./node_modules/node-unrar-js/dist/js/unrar.wasm'],
    },
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'crownpointenergy.com' },
      { protocol: 'https', hostname: '*.supabase.co' },
    ],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ]
  },
}

module.exports = nextConfig
