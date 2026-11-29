import { fileURLToPath } from "node:url"
import { appTestConfig } from "../../shared/vitest-preset"
import viteConfig from "./vite.config"

const dir = fileURLToPath(new URL(".", import.meta.url))

export default appTestConfig(viteConfig, dir)
