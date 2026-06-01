/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    serverComponentsExternalPackages: [
      "pdf-parse",
      "mammoth",
      "@xenova/transformers",
      "sharp",
      "onnxruntime-node",
    ],
  },
  webpack: (config, { isServer }) => {
    if (isServer) {
      // Don't bundle these — let Node `require` them at runtime.
      config.externals.push("@xenova/transformers", "sharp", "onnxruntime-node");
    }
    return config;
  },
};

module.exports = nextConfig;
