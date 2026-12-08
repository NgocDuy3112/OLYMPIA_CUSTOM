import { useEffect } from "react"


export function useExitGuard(active: boolean, message: string): void {
    useEffect(() => {
        if (!active || typeof window === "undefined") return
        const warn = (event: BeforeUnloadEvent) => {
            event.preventDefault()
            event.returnValue = message
            return message
        }
        window.addEventListener("beforeunload", warn)
        return () => window.removeEventListener("beforeunload", warn)
    }, [active, message])
}
