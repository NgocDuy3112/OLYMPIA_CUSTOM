import { DiscordSection, ProfileSection, SecuritySection } from "./sections"
import type { SettingsSection } from "./types"

/**
 * The page is a registry, not a pile of JSX: a new block (the future
 * "Thống kê cá nhân") is one entry here plus its own query — the page shell,
 * its route and its tests stay untouched (design-player-settings §3.7).
 */
export const playerSettingsSections: SettingsSection[] = [
    { id: "profile", title: "Hồ sơ", render: (me) => <ProfileSection me={me} /> },
    { id: "security", title: "Bảo mật", render: (me) => <SecuritySection me={me} /> },
    { id: "discord", title: "Discord", render: (me) => <DiscordSection me={me} /> },
]
