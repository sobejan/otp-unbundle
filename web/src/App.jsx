import { useCallback, useEffect, useState } from "react";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { Theme } from "@astryxdesign/core/theme";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Link } from "@astryxdesign/core/Link";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { ToastViewport, useToast } from "@astryxdesign/core/Toast";
import { VStack } from "@astryxdesign/core/VStack";
import { AccountCard } from "./components/AccountCard.jsx";
import { ExportGuide } from "./components/ExportGuide.jsx";
import { DownloadIcon, LogoMark, MoonIcon, SunIcon } from "./components/icons.jsx";
import { Intake } from "./components/Intake.jsx";
import {
  EMPTY_STATE,
  absorb,
  mergeFound,
  missingBatchWarnings,
  parseFile,
  parseText,
  sampleText,
} from "./lib/accounts-store.js";

const REPO_URL = "https://github.com/sobejan/otp-unbundle";
const TICK_MS = 1000;
const prefersDark = () => window.matchMedia?.("(prefers-color-scheme: dark)").matches;

function useNow() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, []);
  return now;
}

function useOnline() {
  const [isOnline, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  return isOnline;
}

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
    gesture code (about a quarter of the bundle) for a bar that never needs them. */
function TopBar({ mode, onToggleMode }) {
  return (
    <header className="top-bar">
      <div className="brand">
        <LogoMark />
        <Text type="large" weight="semibold">otp-unbundle</Text>
      </div>
      <HStack gap={3} align="center">
        <NetworkStatus />
        <IconButton
          label={mode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          tooltip={mode === "dark" ? "Light mode" : "Dark mode"}
          variant="ghost"
          icon={<Icon icon={mode === "dark" ? SunIcon : MoonIcon} />}
          onClick={onToggleMode}
        />
        <span className="hide-on-phone">
          <Button label="Source" variant="ghost" href={REPO_URL} rel="noopener noreferrer" endContent={<Icon icon="externalLink" size="sm" />} />
        </span>
      </HStack>
    </header>
  );
}

function Workspace({ mode, onToggleMode }) {
  const toast = useToast();
  const now = useNow();
  const [state, setState] = useState(EMPTY_STATE);
  const [notices, setNotices] = useState([]);
  const [isKeysRevealed, setKeysRevealed] = useState(false);
  const [isZipping, setZipping] = useState(false);

  const addNotices = useCallback(
    (items) =>
      setNotices((prev) => [...items.map((n) => ({ ...n, id: `${Date.now()}-${Math.random()}` })), ...prev].slice(0, 5)),
    []
  );

  const ingest = useCallback(
    (found) => {
      setState((prev) => {
        const result = absorb(prev, found);
        const warnings = found.batches.length ? missingBatchWarnings(result.state.batches) : [];
        queueMicrotask(() => {
          addNotices([
            ...found.errors.map((m) => ({ status: "error", title: m })),
            ...(found.warnings || []).map((m) => ({ status: "warning", title: m })),
            ...warnings.map((m) => ({ status: "warning", title: m })),
          ]);
          if (result.added) {
            const dupes = result.duplicates ? `, skipped ${result.duplicates} duplicate${result.duplicates === 1 ? "" : "s"}` : "";
            toast({ body: `Added ${result.added} account${result.added === 1 ? "" : "s"}${dupes}` });
          } else if (result.duplicates) {
            toast({ body: "Already added" });
          }
        });
        return result.state;
      });
    },
    [addNotices, toast]
  );

  const onFiles = useCallback(async (files) => ingest(mergeFound(await Promise.all(files.map(parseFile)))), [ingest]);
  const onText = useCallback((text, source) => ingest(parseText(text, source)), [ingest]);
  const onSample = useCallback(() => ingest(parseText(sampleText(), "Sample")), [ingest]);
  const onError = useCallback((message) => addNotices([{ status: "error", title: message }]), [addNotices]);

  const onCopy = useCallback(
    async (text, message) => {
      try {
        await navigator.clipboard.writeText(text);
        toast({ body: message });
      } catch {
        toast({ body: "Copy failed. Select the text and copy it manually.", type: "error" });
      }
    },
    [toast]
  );

  // Paste a screenshot or URL anywhere on the page.
  useEffect(() => {
    const onPaste = (e) => {
      const files = [...(e.clipboardData?.files || [])];
      if (files.length) {
        e.preventDefault();
        onFiles(files);
        return;
      }
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      const text = e.clipboardData?.getData("text/plain");
      if (text && /otpauth/i.test(text)) {
        e.preventDefault();
        onText(text, "Pasted text");
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [onFiles, onText]);

  useEffect(() => {
    if (location.hash === "#sample") onSample();
  }, [onSample]);

  const downloadZip = async () => {
    setZipping(true);
    try {
      const out = window.OTPU.output;
      out.download(await out.buildZip(state.accounts), "otp-unbundle-accounts.zip");
      addNotices([{ status: "warning", title: "The ZIP holds every secret unencrypted. Delete it once you have imported the accounts." }]);
    } catch (e) {
      onError(`ZIP failed: ${e.message}`);
    } finally {
      setZipping(false);
    }
  };

  const clearAll = () => {
    window.OTPU.output.clearKeys();
    setState(EMPTY_STATE);
    setNotices([]);
    setKeysRevealed(false);
    toast({ body: "Cleared. Nothing was stored anywhere." });
  };

  const count = state.accounts.length;

  const content = (
    <VStack gap={8} paddingBlock={8} paddingInline={4}>
      <VStack gap={4}>
        <VStack gap={2} maxWidth={720}>
          <Heading level={1}>Split a Google Authenticator export</Heading>
          <Text type="large" color="secondary">
            Turn the export QR codes into one setup key and one standard QR code per account, ready for any
            authenticator app.
          </Text>
        </VStack>
        <Banner
          status="info"
          title="Runs entirely in this browser"
          description="Nothing is uploaded. The page's security policy blocks every network request, so you can turn WiFi off before adding your export."
        />
      </VStack>

      <Grid columns={{ minWidth: 300, max: 2 }} gap={8} align="start">
        <Intake onFiles={onFiles} onText={onText} onSample={onSample} onError={onError} />
        <ExportGuide />
      </Grid>

      {notices.length ? (
        <VStack gap={2}>
          {notices.map((n) => (
            <Banner
              key={n.id}
              status={n.status}
              title={n.title}
              isDismissable
              dismissLabel="Dismiss"
              onDismiss={() => setNotices((prev) => prev.filter((x) => x.id !== n.id))}
            />
          ))}
        </VStack>
      ) : null}

      {count ? (
        <VStack as="section" gap={4} aria-labelledby="accounts-heading">
          <HStack gap={3} align="center" justify="between" wrap="wrap">
            <HStack gap={2} align="center">
              <Heading level={2} id="accounts-heading">Accounts</Heading>
              <Badge label={String(count)} />
            </HStack>
            <HStack gap={3} align="center" wrap="wrap">
              <Switch label="Show setup keys" value={isKeysRevealed} onChange={setKeysRevealed} />
              <Button
                label="Download all (.zip)"
                variant="primary"
                icon={<Icon icon={DownloadIcon} />}
                isLoading={isZipping}
                onClick={downloadZip}
              />
              <Button label="Clear" variant="destructive" onClick={clearAll} />
            </HStack>
          </HStack>
          <Text color="secondary">
            Scan each QR code with your new app and check the code matches before you delete anything from Google
            Authenticator. Close this tab when you are done.
          </Text>
          <Grid columns={{ minWidth: 300 }} gap={4}>
            {state.accounts.map((account) => (
              <AccountCard
                key={window.OTPU.accounts.dedupeKey(account)}
                account={account}
                now={now}
                isKeyRevealed={isKeysRevealed}
                onCopy={onCopy}
                onError={onError}
              />
            ))}
          </Grid>
        </VStack>
      ) : null}

      <Text type="supporting" color="secondary">
        MIT licensed (<Link href="./THIRD_PARTY_LICENSES.txt" label="third-party licenses" />). Also available as a
        Python CLI. Everything you add stays in this tab and is gone when you close it.
      </Text>
    </VStack>
  );

  return (
    <>
      <TopBar mode={mode} onToggleMode={onToggleMode} />
      <main className="page-content">{content}</main>
    </>
  );
}

export default function App() {
  const [mode, setMode] = useState(prefersDark() === false ? "light" : "dark");
  return (
    <Theme theme={neutralTheme} mode={mode}>
      <ToastViewport position="bottomEnd" maxVisible={3}>
        <Workspace mode={mode} onToggleMode={() => setMode((m) => (m === "dark" ? "light" : "dark"))} />
      </ToastViewport>
    </Theme>
  );
}
