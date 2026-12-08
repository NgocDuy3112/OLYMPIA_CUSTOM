import { DiscordSection, ProfileSection, SecuritySection } from "./sections"
import type { SettingsSection } from "./types"

export const playerSettingsSections: SettingsSection[] = [
    { id: "profile", title: "Hồ sơ", render: (me) => <ProfileSection me={me} /> },
    { id: "security", title: "Bảo mật", render: (me) => <SecuritySection me={me} /> },
    { id: "discord", title: "Discord", render: (me) => <DiscordSection me={me} /> },
]
