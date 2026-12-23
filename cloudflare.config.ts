import {
  defineConfig,
  defineWorker,
  exports
} from "cf/config";

import * as entrypoint from "./worker/index.ts" with {
  type: "cf-worker"
};

export default defineConfig({
  worker: defineWorker({
    name: "catur-online1",
    entrypoint,
    compatibilityDate: "2026-12-17",
    compatibilityFlags: ["enable_ctx_exports"],
    observability: {
      enabled: true
    },
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*", "/ws"]
    },
    exports: {
      ChessRoom: exports.durableObject({
        storage: "sqlite"
      })
    }
  })
});
