import path from "node:path"
import { mergeConfig, type UserConfig } from "vite"
import { defineConfig } from "vitest/config"

export function appTestConfig(viteConfig: UserConfig, dir: string) {
    return mergeConfig(
        viteConfig,
        defineConfig({
            test: {
                environment: "jsdom",
                setupFiles: [path.resolve(dir, "../../shared/tests/setup-dom.ts")],
                include: ["tests/**/*.test.{ts,tsx}"],
            },
        })
    )
}
