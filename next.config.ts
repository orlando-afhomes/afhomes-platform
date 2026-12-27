import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// IR-CB6D: script and style policy, sent report-only first so nothing can break; enforce it once the browser console shows no violations.
// shortcut: 'unsafe-inline' for scripts and styles because Next adds inline scripts and a per-request nonce would force dynamic
// rendering (breaks cacheComponents and partial prefetching); move to nonces or hashes if that rendering model changes.
// The sign-in calls Google's Identity Toolkit and Secure Token hosts directly (no auth iframe); the emulator hosts are development only.
const contentSecurityPolicyReportOnly = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://psgc.gitlab.io https://psgc.cloud https://challenges.cloudflare.com${isDev ? " http://127.0.0.1:* http://localhost:* ws://localhost:* ws://127.0.0.1:*" : ""}`,
  "frame-src https://challenges.cloudflare.com",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const nextConfig: NextConfig = {
  // Keep recently visited Webpack dev routes warm while switching between screens.
  ...(isDev && { onDemandEntries: { maxInactiveAge: 10 * 60 * 1000, pagesBufferLength: 20 } }),
  agentRules: false,
  cacheComponents: true,
  partialPrefetching: true,
  // OCR (POST /api/v1/ocr/scan): tesseract.js starts a worker thread and loads WASM files at runtime, so it
  // stays outside the bundle; the language data and WASM builds are traced into the server output.
  serverExternalPackages: ["tesseract.js", "tesseract.js-core", "sharp"],
  outputFileTracingIncludes: {
    "/api/v1/commissions/payroll/export": ["./node_modules/@fontsource/noto-sans/files/noto-sans-latin*-400-normal.woff"],
    "/api/v1/vip-documents/**/*": ["./src/server/print-templates/*.{pdf,jpg}", "./node_modules/@fontsource/noto-sans/files/noto-sans-latin*-{400,700}-normal.woff"],
    "/api/v1/ocr/scan": [
      "./src/server/ocr/tessdata/*.traineddata",
      "./node_modules/tesseract.js/src/**/*",
      "./node_modules/tesseract.js-core/*.{js,wasm}",
      // Loaded by the worker script by name, where the build cannot see it (worker-files.test.ts checks this list).
      ...["bmp-js", "is-url", "node-fetch", "regenerator-runtime", "wasm-feature-detect", "zlibjs"].map((name) => `./node_modules/${name}/**/*`),
    ],
  },
  experimental: {
    // src/proxy.ts runs on /api routes; the default 10 MB proxy body limit would cut off a 10 MB file plus multipart overhead.
    proxyClientMaxBodySize: "12mb",
  },
  // QA1204-001: stop other sites from framing the app (clickjacking).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "Content-Security-Policy-Report-Only", value: contentSecurityPolicyReportOnly },
          // IR security-headers finding: stop MIME sniffing and limit what the Referer header leaks.
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // The camera capture dialog needs the camera for this site only; nothing else needs these features.
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
