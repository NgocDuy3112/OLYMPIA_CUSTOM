import { fileURLToPath } from "node:url"
import { apiProxy, createAppConfig } from "../../shared/vite-app-config"

const dir = fileURLToPath(new URL(".", import.meta.url))

export default createAppConfig({
    dir,
    port: 5174,
    proxy: {
        "/portal": apiProxy(true),
        "/api": apiProxy(true),
        "/spectate": apiProxy(true),
    },
})
