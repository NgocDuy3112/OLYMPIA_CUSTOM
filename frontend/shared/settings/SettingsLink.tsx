import { Link } from "react-router-dom"
import { buttonVariants } from "@shared/ui/button"

/**
 * The door to `/settings`. It lives in two very different frames — the deck's
 * lobby stage (container-query units, no page chrome) and the plain gate card —
 * so it takes a tone instead of being restyled at each call site.
 */
export function SettingsLink({ tone = "card" }: { tone?: "card" | "deck" }) {
    if (tone === "deck") {
        return (
            <Link
                to="/settings"
                className="mt-[1.6cqw] inline-block font-sans text-muted-foreground underline underline-offset-4 hover:text-foreground"
                style={{ fontSize: "1.3cqw" }}
            >
                Cài đặt tài khoản
            </Link>
        )
    }
    return (
        <Link to="/settings" className={buttonVariants({ variant: "outline" })}>
            Cài đặt tài khoản
        </Link>
    )
}
