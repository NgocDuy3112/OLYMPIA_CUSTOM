import path from "node:path"
import { fileURLToPath } from "node:url"
import { apiProxy, createAppConfig } from "../../shared/vite-app-config"

const dir = fileURLToPath(new URL(".", import.meta.url))

export default createAppConfig({
    dir,
    port: 5174,
    // Cross-app links (the gameplay LED view) come from the shared configs/.env.
    envDir: path.resolve(dir, "../../../configs"),
    proxy: {
        "/portal": apiProxy(true),
        "/api": apiProxy(true),
        "/spectate": apiProxy(true),
    },
})
