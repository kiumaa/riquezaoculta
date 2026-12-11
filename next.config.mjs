import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Cabeçalhos de segurança aplicados a todas as rotas.
// Nota: CSP não é forçado de propósito — a página carrega scripts de terceiros
// (Meta Pixel, Lottie) e uma CSP rígida partiria o pixel/checkout. Adicionar
// CSP exige testar o funil completo primeiro.
const securityHeaders = [
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" }
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  compress: true,
  reactStrictMode: true,
  typedRoutes: true,
  output: "standalone",
  experimental: {
    devtoolSegmentExplorer: false
  },
  outputFileTracingRoot: __dirname,
  // Garante que os PDFs entregáveis (lidos via process.cwd()/data em runtime) são
  // incluídos no bundle standalone da rota de download — senão dão 404 em produção.
  outputFileTracingIncludes: {
    "/api/download/[reference]": ["./data/guia-1m-em-uma-semana.pdf", "./data/riqueza-oculta-o-metodo.pdf", "./data/riqueza-oculta-fichas.pdf"]
  },
  // Funil antigo -> funil novo. `permanent: false` e sem has/missing: o Next.js
  // mantém a query string (ref de afiliado, utm) em todos os redirecionamentos.
  async redirects() {
    return [
      { source: "/simulador/inicio", destination: "/", permanent: false },
      { source: "/simulador/quiz", destination: "/diagnostico", permanent: false },
      { source: "/simulador/resultado", destination: "/resultado", permanent: false },
      { source: "/oferta", destination: "/resultado", permanent: false },
      { source: "/checkout/contato", destination: "/diagnostico/contacto", permanent: false },
      // Página de provas do Guia 1M (funil antigo), já sem ligações.
      { source: "/provas-sociais", destination: "/", permanent: false }
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  }
};

export default nextConfig;
