/** @type {import('next').NextConfig} */
const nextConfig = {
  // The workspace packages ship ESM; let Next compile them with the app.
  transpilePackages: ["@satrain/core", "@satrain/react", "@satrain/styles"],
};
export default nextConfig;
