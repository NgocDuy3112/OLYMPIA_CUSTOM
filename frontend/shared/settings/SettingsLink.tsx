import { Link } from "react-router-dom"
import { buttonVariants } from "@shared/ui/button"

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
