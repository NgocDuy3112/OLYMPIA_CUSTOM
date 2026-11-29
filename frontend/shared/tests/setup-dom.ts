import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import { afterEach } from "vitest"

if (typeof document !== "undefined") {
    afterEach(cleanup)

    if (typeof document.elementFromPoint !== "function") {
        document.elementFromPoint = () => null
    }
}
