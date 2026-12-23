/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // next-gsc-pdf: puppeteer-core + @sparticuz/chromium ship large native binaries;
  // excluding them from the client bundle via serverExternalPackages keeps the
  // edge/client bundle clean. See app/api/report/[id]/pdf/route.ts.
  serverExternalPackages: ["puppeteer-core", "@sparticuz/chromium"],
};

export default nextConfig;
