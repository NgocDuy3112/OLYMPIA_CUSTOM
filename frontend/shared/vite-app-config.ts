import path from "node:path"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig, type ProxyOptions, type ServerOptions } from "vite"

export const API_TARGET = process.env.API_PROXY_TARGET ?? "http://localhost:3000"

export function apiProxy(ws = false): ProxyOptions {
    return { target: API_TARGET, changeOrigin: false, ws }
}

interface AppConfig {
    dir: string
    port: number
    proxy: Record<string, ProxyOptions>
    envDir?: string
    server?: Partial<ServerOptions>
}

export function createAppConfig({ dir, port, proxy, envDir, server }: AppConfig) {
    return defineConfig({
        root: dir,
        cacheDir: path.resolve(dir, "node_modules/.vite"),
        publicDir: path.resolve(dir, "../../public"),
        plugins: [react(), tailwindcss()],
        resolve: {
            alias: {
                "@": path.resolve(dir, "src"),
                "@shared": path.resolve(dir, "../../shared"),
            },
        },
        ...(envDir === undefined ? {} : { envDir }),
        server: { port, ...server, proxy },
    })
}
