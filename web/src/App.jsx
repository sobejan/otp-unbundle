import { useEffect, useState } from "react";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { Theme } from "@astryxdesign/core/theme";
import { Banner } from "@astryxdesign/core/Banner";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { ToastViewport } from "@astryxdesign/core/Toast";
import { VStack } from "@astryxdesign/core/VStack";
import { AccountsSection } from "./components/AccountsSection.jsx";
import { ExportGuide } from "./components/ExportGuide.jsx";
import { Intake } from "./components/Intake.jsx";
import { Notices } from "./components/Notices.jsx";
import { TopBar } from "./components/TopBar.jsx";
import { useAccounts } from "./hooks/useAccounts.js";
import { usePasteAnywhere } from "./hooks/usePasteAnywhere.js";

const prefersDark = () => window.matchMedia?.("(prefers-color-scheme: dark)").matches;

function Intro() {
  return (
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
  );
}

function Workspace() {
  const store = useAccounts();
  const { addFiles, addText, addSample } = store;
  usePasteAnywhere(addFiles, addText);
  useEffect(() => {
    if (location.hash === "#sample") addSample();
  }, [addSample]);

  return (
    <VStack gap={8} paddingBlock={8} paddingInline={4}>
      <Intro />
      <Grid columns={{ minWidth: 300, max: 2 }} gap={8} align="start">
        <Intake onFiles={addFiles} onText={addText} onSample={addSample} onError={store.reportError} />
        <ExportGuide />
      </Grid>
      <Notices notices={store.notices} onDismiss={store.dismissNotice} />
      {store.accounts.length ? (
        <AccountsSection
          accounts={store.accounts}
          onClear={store.clear}
          onNotice={store.addNotices}
          onError={store.reportError}
        />
      ) : null}
      <Text type="supporting" color="secondary">
        MIT licensed (<Link href="./THIRD_PARTY_LICENSES.txt" label="third-party licenses" />). Also available as a
        Python CLI. Everything you add stays in this tab and is gone when you close it.
      </Text>
    </VStack>
  );
}

export default function App() {
  const [mode, setMode] = useState(prefersDark() === false ? "light" : "dark");
  return (
    <Theme theme={neutralTheme} mode={mode}>
      <ToastViewport position="bottomEnd" maxVisible={3}>
        <TopBar mode={mode} onToggleMode={() => setMode((m) => (m === "dark" ? "light" : "dark"))} />
        <main className="page-content">
          <Workspace />
        </main>
      </ToastViewport>
    </Theme>
  );
}
