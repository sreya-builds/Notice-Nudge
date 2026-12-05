import { useEffect, useState } from "react";
import { ensureAnonymousUser } from "./lib/firebase";

export default function App() {
  const [status, setStatus] = useState(
    "Creating your private NoticeNudge session...",
  );

  useEffect(() => {
    let isMounted = true;

    ensureAnonymousUser()
      .then(() => {
        if (!isMounted) {
          return;
        }

        setStatus(
          `Private student session ready. Your saved notices stay private on this device.`,
        );
      })
      .catch((error: unknown) => {
        if (!isMounted) {
          return;
        }

        const message =
          error instanceof Error
            ? error.message
            : "Unknown Firebase connection error.";

        setStatus(`Firebase connection issue: ${message}`);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <main>
      <h1>NoticeNudge</h1>
      <p>Turn college notices into clear action plans.</p>
      <p>{status}</p>
    </main>
  );
}