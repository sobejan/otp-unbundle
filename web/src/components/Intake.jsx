import { useEffect, useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Divider } from "@astryxdesign/core/Divider";
import { FileInput } from "@astryxdesign/core/FileInput";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Kbd } from "@astryxdesign/core/Kbd";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { VStack } from "@astryxdesign/core/VStack";
import { CameraIcon, ImageIcon, LinkIcon } from "./icons.jsx";

const ACCEPT = "image/*,.heic,.heif,.json,.2fas,.txt";
const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

function ImagePanel({ onFiles }) {
  return (
    <VStack gap={2}>
      <FileInput
        label="Export screenshots"
        isLabelHidden
        mode="dropzone"
        isMultiple
        accept={ACCEPT}
        value={[]}
        placeholder="Drop screenshots or photos of the export QR codes"
        onChange={(files) => {
          const list = Array.isArray(files) ? files : files ? [files] : [];
          if (list.length) onFiles(list);
        }}
        width="100%"
      />
      <Text type="supporting" color="secondary">
        PNG, JPG or HEIC. Several QR codes in one image is fine. Aegis, 2FAS and Authy-style JSON exports work too.
        You can also paste a screenshot anywhere on this page with <Kbd keys={isMac ? "⌘+V" : "Ctrl+V"} />.
      </Text>
    </VStack>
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
    <form onSubmit={submit}>
      <VStack gap={3}>
        <TextArea
          label="Export or account URL"
          description="One otpauth-migration:// or otpauth:// URL per line."
          placeholder={"otpauth-migration://offline?data=…"}
          rows={4}
          value={value}
          onChange={(v) => setValue(v)}
          hasSpellCheck={false}
          autoCapitalize="off"
          hasAutoCorrect={false}
          autoComplete="off"
          width="100%"
        />
        <HStack>
          <Button type="submit" label="Decode" variant="primary" isDisabled={!value.trim()} />
        </HStack>
      </VStack>
    </form>
  );
}

function CameraPanel({ onText, onError }) {
  const videoRef = useRef(null);
  const stopRef = useRef(null);
  const [isRunning, setRunning] = useState(false);
  const [status, setStatus] = useState("Point the camera at an export QR code. Show each one in turn.");

  const stop = () => {
    if (stopRef.current) stopRef.current();
    stopRef.current = null;
    setRunning(false);
  };

  useEffect(() => stop, []);

  const start = async () => {
    setRunning(true);
    try {
      stopRef.current = await window.OTPU.scan.startCamera(videoRef.current, (text) => {
        const batch = /otpauth-migration/i.test(text)
          ? (() => {
              try {
                return window.OTPU.accounts.parseMigrationUri(text, "camera");
              } catch {
                return null;
              }
            })()
          : null;
        setStatus(
          batch && batch.batchSize > 1
            ? `Got QR code ${batch.batchIndex + 1} of ${batch.batchSize}. Show the next one.`
            : "Got it. Show another QR code, or stop the camera."
        );
        onText(text, "Camera");
      });
    } catch (e) {
      onError(e.name === "NotAllowedError" ? "Camera permission was denied." : e.message);
      stop();
    }
  };

  return (
    <VStack gap={3}>
      <video ref={videoRef} className="camera-view" muted playsInline hidden={!isRunning} />
      <Text type="supporting" color="secondary">
        {isRunning ? status : "Useful on Android, where Google Authenticator blocks screenshots: scan the export from a second device."}
      </Text>
      <HStack>
        {isRunning ? (
          <Button label="Stop camera" onClick={stop} />
        ) : (
          <Button label="Start camera" variant="primary" icon={<Icon icon={CameraIcon} />} onClick={start} />
        )}
      </HStack>
    </VStack>
  );
}

function useIsNarrow(query = "(max-width: 480px)") {
  const [isNarrow, setNarrow] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return undefined;
    const sync = () => setNarrow(mq.matches);
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, [query]);
  return isNarrow;
}

export function Intake({ onFiles, onText, onSample, onError }) {
  const [mode, setMode] = useState("image");
  // Icons plus labels do not fit three segments on a phone; keep the labels.
  const isNarrow = useIsNarrow();
  const segmentIcon = (icon) => (isNarrow ? undefined : <Icon icon={icon} />);
  return (
    <Card padding={5}>
      <VStack gap={4}>
        <VStack gap={1}>
          <Heading level={2}>Add your export</Heading>
          <Text color="secondary">Add every QR code from the export. Batches are merged and duplicates skipped.</Text>
        </VStack>
        <SegmentedControl label="Input method" value={mode} onChange={setMode} layout="fill">
          <SegmentedControlItem value="image" label="Image" icon={segmentIcon(ImageIcon)} />
          <SegmentedControlItem value="text" label="URL" icon={segmentIcon(LinkIcon)} />
          <SegmentedControlItem value="camera" label="Camera" icon={segmentIcon(CameraIcon)} />
        </SegmentedControl>
        {mode === "image" ? <ImagePanel onFiles={onFiles} /> : null}
        {mode === "text" ? <TextPanel onText={onText} /> : null}
        {mode === "camera" ? <CameraPanel onText={onText} onError={onError} /> : null}
        <Divider />
        <HStack gap={2} align="center" justify="between" wrap="wrap">
          <Text type="supporting" color="secondary">No export to hand? Try it with five fake accounts.</Text>
          <Button label="Load sample" size="sm" variant="ghost" onClick={onSample} />
        </HStack>
      </VStack>
    </Card>
  );
}
