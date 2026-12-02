/** @type {import('next').NextConfig} */
const nextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Allow ngrok tunnel hosts so dev resources (/_next/*, HMR websocket) are not
  // blocked with 403 "Blocked cross-origin request" when the site is opened
  // from another device via https://<id>.ngrok-free.app.
  allowedDevOrigins: ["*.ngrok-free.app", "*.ngrok.io", "*.ngrok.app"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  serverExternalPackages: [
    "@prisma/client",
    "@prisma/adapter-pg",
    "pg",
    // Native/wasm packages must stay external: Turbopack bundling rewrites
    // their internal paths to "/ROOT/..." which breaks emscripten wasm lookup
    // (draco3dgltf) and the .node binary loading (sharp).
    "@gltf-transform/core",
    "@gltf-transform/extensions",
    "@gltf-transform/functions",
    "draco3dgltf",
  ],
};

export default nextConfig;
