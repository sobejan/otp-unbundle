import { useEffect, useRef, useState } from "react";
import { Button, IconButton } from "../ui/Button.jsx";
import { Card } from "../ui/Card.jsx";
import { LinearProgress } from "../ui/Progress.jsx";

const LOW_SECONDS = 5;
const QR_PIXELS_PER_MODULE = 6;
const MASK = "•••• •••• •••• ••••";

const groupInFours = (s) => s.replace(/(.{4})/g, "$1 ").trim();
const formatCode = (code) =>
  code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code.length === 8 ? `${code.slice(0, 4)} ${code.slice(4)}` : code;
const monogram = (title) =>
  title
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "?";

function useLiveCode(account, now) {
  const [code, setCode] = useState(null);
  const [isUnsupported, setUnsupported] = useState(false);
  const step = account.type === "hotp" ? account.counter : Math.floor(now / 1000 / account.period);
  useEffect(() => {
    let isCurrent = true;
    window.OTPU.output
      .currentCode(account, now)
      .then((value) => {
        if (!isCurrent) return;
        setCode(value);
        setUnsupported(value === null);
      })
      .catch(() => isCurrent && setUnsupported(true));
    return () => {
      isCurrent = false;
    };
    // Recompute only when the time step changes, not every second.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account, step]);
  return { code, isUnsupported };
}

function CardHeader({ title, subtitle, isTotp }) {
  return (
    <div className="account-card__header">
      <span className="account-card__avatar" aria-hidden="true">{monogram(title)}</span>
      <div className="account-card__titles">
        <h3 className="account-card__title">{title}</h3>
        {subtitle ? <p className="account-card__subtitle">{subtitle}</p> : null}
      </div>
      {isTotp ? null : <span className="tag">HOTP</span>}
    </div>
  );
}

/** The live code (click to copy), its countdown for TOTP, and the account's parameters. */
function LiveCode({ account, now, onCopy }) {
  const { code, isUnsupported } = useLiveCode(account, now);
  const isTotp = account.type === "totp";
  const left = isTotp ? window.OTPU.output.secondsLeft(account, now) : 0;
  const details = [account.algorithm, `${account.digits} digits`, isTotp ? `${account.period}s` : `counter ${account.counter}`].join(" · ");
  return (
    <div className="live-code">
      <p className="overline">{isTotp ? "Current code" : "Next code"}</p>
      {isUnsupported ? (
        <p className="t-body-medium on-surface-variant">
          {account.algorithm === "MD5" ? "MD5 codes can't be computed in a browser" : "Code unavailable here"}
        </p>
      ) : (
        <button
          type="button"
          className="otp-code state-layer"
          aria-label={code ? `${code}, copy code` : "Code loading"}
          title="Copy code"
          onClick={() => code && onCopy(code, "Code copied")}
        >
          {code ? formatCode(code) : "··· ···"}
        </button>
      )}
      {isTotp && !isUnsupported ? (
        <div className="live-code__countdown">
          <LinearProgress
            label="Time until the code changes"
            value={left}
            max={account.period}
            tone={left <= LOW_SECONDS ? "error" : "primary"}
          />
          <p className={`t-body-small tabular${left <= LOW_SECONDS ? " is-low" : " on-surface-variant"}`}>{`Changes in ${left}s`}</p>
        </div>
      ) : null}
      <p className="t-body-small on-surface-variant">{details}</p>
    </div>
  );
}

/** The Base32 setup key, masked until revealed, with copy. */
function SetupKey({ secret, isKeyRevealed, onCopy }) {
  const [isRevealed, setRevealed] = useState(isKeyRevealed);
  useEffect(() => setRevealed(isKeyRevealed), [isKeyRevealed]);
  return (
    <div className="setup-key">
      <p className="overline">Setup key</p>
      <div className="setup-key__row">
        <span className="secret" data-masked={String(!isRevealed)}>
          {isRevealed ? (
            groupInFours(secret)
          ) : (
            <>
              <span aria-hidden="true">{MASK}</span>
              <span className="visually-hidden">Hidden</span>
            </>
          )}
        </span>
        <div className="setup-key__actions">
          <IconButton
            label={isRevealed ? "Hide setup key" : "Show setup key"}
            icon={isRevealed ? "visibility_off" : "visibility"}
            onClick={() => setRevealed((v) => !v)}
          />
          <IconButton
            label="Copy setup key"
            icon="content_copy"
            tooltipAlign="end"
            onClick={() => onCopy(secret, "Setup key copied")}
          />
        </div>
      </div>
    </div>
  );
}

export function AccountCard({ account, now, isKeyRevealed, onCopy, onError }) {
  const out = window.OTPU.output;
  const uri = window.OTPU.accounts.buildUri(account);
  const title = account.issuer || account.account || "Unnamed account";
  const canvasRef = useRef(null);

  useEffect(() => {
    if (canvasRef.current) out.drawQr(canvasRef.current, uri, QR_PIXELS_PER_MODULE);
  }, [out, uri]);

  const downloadPng = async () => {
    try {
      out.download(await out.pngBlob(uri), `${out.slugify(`${title} ${account.account}`)}.png`);
    } catch (e) {
      onError(`PNG download failed: ${e.message}`);
    }
  };

  return (
    <Card variant="outlined" as="article" className="account-card" aria-label={title}>
      <CardHeader title={title} subtitle={account.issuer ? account.account : ""} isTotp={account.type === "totp"} />
      <div className="account-card__body">
        <canvas ref={canvasRef} className="qr-tile" role="img" aria-label={`QR code for ${title}`} />
        <LiveCode account={account} now={now} onCopy={onCopy} />
      </div>
      <hr className="md-divider" />
      <SetupKey secret={account.secret} isKeyRevealed={isKeyRevealed} onCopy={onCopy} />
      <div className="account-card__actions">
        <Button label="Download PNG" variant="tonal" icon="download" onClick={downloadPng} />
        <Button label="Copy otpauth URI" variant="text" onClick={() => onCopy(uri, "otpauth URI copied")} />
      </div>
    </Card>
  );
}
