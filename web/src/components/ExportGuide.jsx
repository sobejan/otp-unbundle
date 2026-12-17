const STEPS = [
  ["Open the export screen", "In Google Authenticator, open the menu and choose Transfer accounts, then Export accounts."],
  ["Pick accounts", "Select the accounts and tap Next. More than about ten accounts are split across several QR codes."],
  ["Capture each QR code", "Take screenshots on iPhone. Android blocks them there, so use the Camera tab from another device or take a photo."],
  ["Import and verify", "Scan each account's new QR code in your new app and check the code matches before deleting anything."],
];

/** The export steps as an MD3 three-line list with numbered leading elements. */
export function ExportGuide() {
  return (
    <section className="export-guide" aria-labelledby="guide-heading">
      <h2 id="guide-heading" className="t-headline-small">Getting the export out of Google Authenticator</h2>
      <ol className="step-list">
        {STEPS.map(([title, body], i) => (
          <li key={title} className="step-list__item">
            <span className="step-list__number" aria-hidden="true">{i + 1}</span>
            <div className="step-list__text">
              <p className="t-title-medium">{title}</p>
              <p className="t-body-medium on-surface-variant">{body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
