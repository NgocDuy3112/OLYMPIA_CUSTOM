import path from "node:path"
import { fileURLToPath } from "node:url"
import { apiProxy, createAppConfig } from "../../shared/vite-app-config"

const dir = fileURLToPath(new URL(".", import.meta.url))

export default createAppConfig({
    dir,
    port: 5176,
    envDir: path.resolve(dir, "../../../configs"),
    proxy: {
        "/api": apiProxy(),
        "/auth/google": apiProxy(),
        "/public": apiProxy(),
    },
})
