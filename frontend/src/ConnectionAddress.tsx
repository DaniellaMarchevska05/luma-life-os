import { useState } from "react";

export default function ConnectionAddress({ address }: { address: string }) {
  const [message, setMessage] = useState("");
  return (
    <div className="connection-address">
      <code className="connection-uri">{address}</code>
      <button
        type="button"
        className="button secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(address);
            setMessage("Address copied.");
          } catch {
            setMessage(
              "Copy isn’t available here. Select and copy the address above.",
            );
          }
        }}
      >
        Copy callback address
      </button>
      <span className="small muted" role="status">
        {message}
      </span>
    </div>
  );
}
