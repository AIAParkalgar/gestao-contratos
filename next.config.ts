import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Na Netlify, o motor Prisma da máquina de compilação (17 MB, inútil no servidor) é apagado pelo
  // script build:netlify (package.json) depois das migrações e antes do next build.
  // Nota: experimental.staleTimes (cache de páginas no browser) foi testado e retirado: em certas
  // sequências de navegação impedia os links de mudar de página (Next.js 15.5).
};

export default nextConfig;
