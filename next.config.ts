import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // O servidor da Netlify (AWS Lambda) só precisa do motor Prisma "rhel"; a cópia "debian" é a da
  // máquina de compilação e ocupava 17 MB no pacote, atrasando o arranque a frio.
  ...(process.env.NETLIFY
    ? { outputFileTracingExcludes: { "*": ["node_modules/.prisma/client/libquery_engine-debian-*"] } }
    : {}),
  // Nota: experimental.staleTimes (cache de páginas no browser) foi testado e retirado: em certas
  // sequências de navegação impedia os links de mudar de página (Next.js 15.5).
};

export default nextConfig;
