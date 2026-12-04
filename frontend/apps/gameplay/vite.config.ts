import path from "node:path"
import { fileURLToPath } from "node:url"
import { apiProxy, createAppConfig } from "../../shared/vite-app-config"

const dir = fileURLToPath(new URL(".", import.meta.url))

export default createAppConfig({
    dir,
    port: 5175,
    envDir: path.resolve(dir, "../../../configs"),
    proxy: {
        "/api": apiProxy(true),
        // The LED view at /tournaments/:id/matches/:id/audience reads the public
        // spectate feed — same path the audience host proxies.
        "/spectate": apiProxy(true),
        // The Google entry point lives on the backend; without this the host answers
        // with the SPA shell and the sign-in flow never starts (results already proxies it).
        "/auth/google": apiProxy(),
    },
})
