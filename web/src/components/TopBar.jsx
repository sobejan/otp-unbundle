import { useEffect, useState } from "react";
import { useOnline } from "../hooks/useOnline.js";
import { Button, IconButton } from "../ui/Button.jsx";
import { Icon, LogoMark } from "../ui/icons.jsx";

const REPO_URL = "https://github.com/sobejan/otp-unbundle";

/** Online/offline indicator. Not a chip: MD3 chips are interactive and this only reports state. */
function NetworkStatus() {
  const isOnline = useOnline();
  return (
    <span className={`network-status network-status--${isOnline ? "online" : "offline"}`} role="status">
      <Icon name={isOnline ? "wifi" : "wifi_off"} />
      <span className="network-status__label">{isOnline ? "Online · you can turn WiFi off now" : "Offline"}</span>
    </span>
  );
}

function useIsScrolled() {
  const [isScrolled, setScrolled] = useState(false);
  useEffect(() => {
    const sync = () => setScrolled(window.scrollY > 0);
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    return () => window.removeEventListener("scroll", sync);
  }, []);
  return isScrolled;
}

/** MD3 small top app bar. Its container moves to surface-container once the page scrolls. */
export function TopBar({ scheme, onToggleScheme }) {
  const isScrolled = useIsScrolled();
  return (
    <header className={`top-app-bar${isScrolled ? " is-scrolled" : ""}`}>
      <div className="top-app-bar__inner">
        <div className="top-app-bar__brand">
          <LogoMark />
          <span className="top-app-bar__title">otp-unbundle</span>
        </div>
        <div className="top-app-bar__actions">
          <NetworkStatus />
          <IconButton
            label="Dark theme"
            tooltip={scheme === "dark" ? "Use light theme" : "Use dark theme"}
            icon="dark_mode"
            selectedIcon="light_mode"
            isSelected={scheme === "dark"}
            tooltipAlign="end"
            onClick={onToggleScheme}
          />
          <Button
            label="Source"
            variant="text"
            trailingIcon="open_in_new"
            href={REPO_URL}
            rel="noopener noreferrer"
            className="hide-on-compact"
          />
        </div>
      </div>
    </header>
  );
}
