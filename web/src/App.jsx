import { useEffect } from "react";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { Theme } from "@astryxdesign/core/theme";
import { ToastViewport } from "@astryxdesign/core/Toast";
import { AccountsSection } from "./components/AccountsSection.jsx";
import { ExportGuide } from "./components/ExportGuide.jsx";
import { Intake } from "./components/Intake.jsx";
import { Notices } from "./components/Notices.jsx";
import { TopBar } from "./components/TopBar.jsx";
import { useAccounts } from "./hooks/useAccounts.js";
import { useColorScheme } from "./hooks/useColorScheme.js";
import { usePasteAnywhere } from "./hooks/usePasteAnywhere.js";
import { Callout } from "./ui/Callout.jsx";
import { installRipple } from "./ui/ripple.js";

installRipple();

function Intro() {
  return (
    <section className="intro" aria-labelledby="page-title">
      <div className="intro__text">
        <h1 id="page-title" className="t-display-small">Split a Google Authenticator export</h1>
        <p className="t-body-large on-surface-variant">
          Turn the export QR codes into one setup key and one standard QR code per account, ready for any
          authenticator app.
        </p>
      </div>
      <Callout
        tone="info"
        title="Runs entirely in this browser"
        description="Nothing is uploaded. The page's security policy blocks every network request, so you can turn WiFi off before adding your export."
      />
    </section>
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
    <>
      <Intro />
      <div className="intake-grid">
        <Intake onFiles={addFiles} onText={addText} onSample={addSample} onError={store.reportError} />
        <ExportGuide />
      </div>
      <Notices notices={store.notices} onDismiss={store.dismissNotice} />
      {store.accounts.length ? (
        <AccountsSection
          accounts={store.accounts}
          onClear={store.clear}
          onNotice={store.addNotices}
          onError={store.reportError}
        />
      ) : null}
      <footer className="page-footer t-body-small on-surface-variant">
        MIT licensed (<a href="./THIRD_PARTY_LICENSES.txt">third-party licenses</a>). Also available as a Python
        CLI. Everything you add stays in this tab and is gone when you close it.
      </footer>
    </>
  );
}

export default function App() {
  const { scheme, toggle } = useColorScheme();
  return (
    <Theme theme={neutralTheme} mode={scheme}>
      <ToastViewport position="bottomEnd" maxVisible={3}>
        <TopBar scheme={scheme} onToggleScheme={toggle} />
        <main className="page-content">
          <Workspace />
        </main>
      </ToastViewport>
    </Theme>
  );
}
