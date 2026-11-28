import type { NextConfig } from "next";

// GitHub Pages 배포용: PAGES=1 일 때 정적 사이트로 내보내고 /exam-filter 경로에서 동작하게 한다.
const pages = process.env.PAGES === "1";

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_BASE_PATH: pages ? "/exam-filter" : "" },
  ...(pages ? { output: "export", basePath: "/exam-filter", trailingSlash: true, images: { unoptimized: true } } : {}),
  // 정적 내보내기에서는 PPR(cacheComponents)을 쓸 수 없다
  cacheComponents: !pages,
  partialPrefetching: !pages,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
