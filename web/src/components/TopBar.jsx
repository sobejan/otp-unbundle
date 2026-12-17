import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { Text } from "@astryxdesign/core/Text";
import { useOnline } from "../hooks/useOnline.js";
import { LogoMark, MoonIcon, SunIcon } from "./icons.jsx";

const REPO_URL = "https://github.com/sobejan/otp-unbundle";

function NetworkStatus() {
  const isOnline = useOnline();
  return (
    <HStack gap={1.5} align="center">
      <StatusDot variant={isOnline ? "warning" : "success"} label={isOnline ? "Online" : "Offline"} />
      <span className="hide-on-phone">
        <Text type="supporting" color="secondary">
          {isOnline ? "Online. You can turn WiFi off now" : "Offline"}
        </Text>
      </span>
    </HStack>
  );
}

/** Page header. Plain markup with Astryx parts: TopNav would pull in its mobile drawer and
    gesture code for a bar that never needs them. */
export function TopBar({ mode, onToggleMode }) {
  const isDark = mode === "dark";
  return (
    <header className="top-bar">
      <div className="brand">
        <LogoMark />
        <Text type="large" weight="semibold">otp-unbundle</Text>
      </div>
      <HStack gap={3} align="center">
        <NetworkStatus />
        <IconButton
          label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          tooltip={isDark ? "Light mode" : "Dark mode"}
          variant="ghost"
          icon={<Icon icon={isDark ? SunIcon : MoonIcon} />}
          onClick={onToggleMode}
        />
        <span className="hide-on-phone">
          <Button label="Source" variant="ghost" href={REPO_URL} rel="noopener noreferrer" endContent={<Icon icon="externalLink" size="sm" />} />
        </span>
      </HStack>
    </header>
  );
}
