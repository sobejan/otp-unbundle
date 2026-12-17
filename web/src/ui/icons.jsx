// Material Symbols (Outlined, weight 400), bundled as raw SVG and reduced to their path data, so
// no icon font is shipped and nothing is fetched. Each icon draws in currentColor.
import add_photo_alternate from "@material-symbols/svg-400/outlined/add_photo_alternate.svg?raw";
import check from "@material-symbols/svg-400/outlined/check.svg?raw";
import close from "@material-symbols/svg-400/outlined/close.svg?raw";
import content_copy from "@material-symbols/svg-400/outlined/content_copy.svg?raw";
import dark_mode from "@material-symbols/svg-400/outlined/dark_mode.svg?raw";
import download from "@material-symbols/svg-400/outlined/download.svg?raw";
import error from "@material-symbols/svg-400/outlined/error.svg?raw";
import folder_zip from "@material-symbols/svg-400/outlined/folder_zip.svg?raw";
import light_mode from "@material-symbols/svg-400/outlined/light_mode.svg?raw";
import open_in_new from "@material-symbols/svg-400/outlined/open_in_new.svg?raw";
import photo_camera from "@material-symbols/svg-400/outlined/photo_camera.svg?raw";
import shield_lock from "@material-symbols/svg-400/outlined/shield_lock.svg?raw";
import videocam_off from "@material-symbols/svg-400/outlined/videocam_off.svg?raw";
import visibility from "@material-symbols/svg-400/outlined/visibility.svg?raw";
import visibility_off from "@material-symbols/svg-400/outlined/visibility_off.svg?raw";
import warning from "@material-symbols/svg-400/outlined/warning.svg?raw";
import wifi from "@material-symbols/svg-400/outlined/wifi.svg?raw";
import wifi_off from "@material-symbols/svg-400/outlined/wifi_off.svg?raw";

const pathOf = (svg) => /\sd="([^"]+)"/.exec(svg)[1];

const PATHS = Object.fromEntries(
  Object.entries({
    add_photo_alternate, check, close, content_copy, dark_mode, download, error, folder_zip,
    light_mode, open_in_new, photo_camera, shield_lock, videocam_off, visibility,
    visibility_off, warning, wifi, wifi_off,
  }).map(([name, svg]) => [name, pathOf(svg)])
);

/** A decorative Material Symbol. Name the control it sits in, not the icon. */
export function Icon({ name, className = "" }) {
  return (
    <svg className={`md-icon ${className}`} viewBox="0 -960 960 960" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** Product mark: three QR finder squares, the fourth split off. */
export const LogoMark = () => (
  <svg className="logo-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <g fill="currentColor">
      <rect x="2" y="2" width="8.5" height="8.5" rx="2" />
      <rect x="13.5" y="2" width="8.5" height="8.5" rx="2" />
      <rect x="2" y="13.5" width="8.5" height="8.5" rx="2" />
      <rect x="15" y="15" width="7" height="7" rx="2" opacity="0.55" />
    </g>
  </svg>
);
