import { fileURLToPath } from "node:url"
import { apiProxy, createAppConfig } from "../../shared/vite-app-config"

const dir = fileURLToPath(new URL(".", import.meta.url))

export default createAppConfig({
    dir,
    port: 5177,
    server: { host: true, allowedHosts: ["host.containers.internal"] },
    proxy: {
        "/spectate": apiProxy(true),
        "/public": apiProxy(true),
    },
})
