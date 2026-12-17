import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../ui/Button.jsx";
import { Card } from "../ui/Card.jsx";
import { Tabs } from "../ui/Tabs.jsx";
import { TextArea } from "../ui/TextField.jsx";
import { Icon } from "../ui/icons.jsx";

const ACCEPT = "image/*,.heic,.heif,.json,.2fas,.txt";
const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

const TABS = [
  { value: "image", label: "Image" },
  { value: "text", label: "URL" },
  { value: "camera", label: "Camera" },
];

/** Drop area plus a real button that opens the file picker, so it works from the keyboard. */
function ImagePanel({ onFiles }) {
  const inputRef = useRef(null);
  const hintId = useId();
  const [isDragging, setDragging] = useState(false);

  const take = (fileList) => {
    const list = [...(fileList || [])];
    if (list.length) onFiles(list);
  };

  return (
    <div className="panel-stack">
      <div
        className={`drop-zone${isDragging ? " is-dragging" : ""}`}
        onDragEnter={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          take(e.dataTransfer.files);
        }}
      >
        <Icon name="add_photo_alternate" className="drop-zone__icon" />
        <p className="t-body-large">Drop screenshots or photos of the export QR codes</p>
        <Button
          label="Choose images"
          variant="tonal"
          aria-describedby={hintId}
          onClick={() => inputRef.current?.click()}
        />
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          hidden
          aria-label="Export screenshots"
          onChange={(e) => {
            take(e.target.files);
            e.target.value = ""; // choosing the same file again should add it again
          }}
        />
      </div>
      <p className="t-body-small on-surface-variant" id={hintId}>
        PNG, JPG or HEIC. Several QR codes in one image is fine. Aegis, 2FAS and Authy-style JSON exports work too.
        You can also paste a screenshot anywhere on this page with{" "}
        <kbd className="keycap">{isMac ? "⌘" : "Ctrl"}</kbd> <kbd className="keycap">V</kbd>.
      </p>
    </div>
  );
}

function TextPanel({ onText }) {
  const [value, setValue] = useState("");
  const submit = (e) => {
    e.preventDefault();
    if (!value.trim()) return;
    onText(value, "Pasted URL");
    setValue("");
  };
  return (
    <form onSubmit={submit} className="panel-stack">
      <TextArea
        label="Export or account URL"
        supportingText="One otpauth-migration:// or otpauth:// URL per line."
        placeholder="otpauth-migration://offline?data=…"
        rows={4}
        value={value}
        onChange={setValue}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
      />
      <div>
        <Button type="submit" label="Decode" variant="filled" isDisabled={!value.trim()} />
      </div>
    </form>
  );
}

/** Status line for a code the camera just read: which QR code of a multi-QR export it was. */
function cameraStatus(text) {
  if (!/otpauth-migration/i.test(text)) return "Got it. Show another QR code, or stop the camera.";
  try {
    const batch = window.OTPU.accounts.parseMigrationUri(text, "camera");
    if (batch.batchSize > 1) return `Got QR code ${batch.batchIndex + 1} of ${batch.batchSize}. Show the next one.`;
  } catch {
    /* reported by onText below */
  }
  return "Got it. Show another QR code, or stop the camera.";
}

function CameraPanel({ onText, onError }) {
  const videoRef = useRef(null);
  const stopRef = useRef(null);
  const abortRef = useRef(null);
  const [isRunning, setRunning] = useState(false);
  const [status, setStatus] = useState("Point the camera at an export QR code. Show each one in turn.");

  const stop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    stopRef.current?.();
    stopRef.current = null;
    setRunning(false);
  };

  // Leaving the Camera tab, even while the permission prompt is still open, releases the camera.
  useEffect(() => stop, []);

  const onCode = (text) => {
    setStatus(cameraStatus(text));
    onText(text, "Camera");
  };

  const start = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    try {
      const stopCamera = await window.OTPU.scan.startCamera(videoRef.current, onCode, controller.signal);
      if (controller.signal.aborted) stopCamera(); // stopped while the video was starting
      else stopRef.current = stopCamera;
    } catch (e) {
      if (controller.signal.aborted) return;
      onError(e.name === "NotAllowedError" ? "Camera permission was denied." : e.message);
      stop();
    }
  };

  return (
    <div className="panel-stack">
      <video ref={videoRef} className="camera-view" muted playsInline hidden={!isRunning} />
      <p className="t-body-medium on-surface-variant" aria-live="polite">
        {isRunning ? status : "Useful on Android, where Google Authenticator blocks screenshots: scan the export from a second device."}
      </p>
      <div>
        {isRunning ? (
          <Button label="Stop camera" variant="outlined" icon="videocam_off" onClick={stop} />
        ) : (
          <Button label="Start camera" variant="filled" icon="photo_camera" onClick={start} />
        )}
      </div>
    </div>
  );
}

export function Intake({ onFiles, onText, onSample, onError }) {
  const [mode, setMode] = useState("image");
  return (
    <Card variant="filled" as="section" className="intake" aria-labelledby="intake-heading">
      <div className="intake__header">
        <h2 id="intake-heading" className="t-headline-small">Add your export</h2>
        <p className="t-body-medium on-surface-variant">
          Add every QR code from the export. Batches are merged and duplicates skipped.
        </p>
      </div>
      <Tabs label="Input method" tabs={TABS} value={mode} onChange={setMode}>
        {mode === "image" ? <ImagePanel onFiles={onFiles} /> : null}
        {mode === "text" ? <TextPanel onText={onText} /> : null}
        {mode === "camera" ? <CameraPanel onText={onText} onError={onError} /> : null}
      </Tabs>
      <hr className="md-divider" />
      <div className="intake__sample">
        <p className="t-body-medium on-surface-variant">No export to hand? Try it with five fake accounts.</p>
        <Button label="Load sample" variant="text" onClick={onSample} />
      </div>
    </Card>
  );
}
