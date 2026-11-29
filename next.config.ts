import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "onnxruntime-node", "sharp"],
  // Lets phones on the same Wi-Fi use the dev server by this PC's LAN address.
  allowedDevOrigins: ["127.0.0.1", "localhost", "192.168.*.*", "10.*.*.*"],
};

export default nextConfig;
