import { Callout } from "../ui/Callout.jsx";

/** Dismissable errors and warnings about the last inputs. */
export function Notices({ notices, onDismiss }) {
  if (!notices.length) return null;
  return (
    <div className="notices">
      {notices.map((n) => (
        <Callout key={n.id} tone={n.status} title={n.title} onDismiss={() => onDismiss(n.id)} />
      ))}
    </div>
  );
}
