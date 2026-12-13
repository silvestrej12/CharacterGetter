import * as React from "react";
import { cn } from "@/lib/utils";

const PRIMOGEM_ICON_URL = "https://enka.network/ui/UI_ItemIcon_201.png";
const INTERTWINED_FATE_ICON_URL = "https://enka.network/ui/UI_ItemIcon_223.png";
const ACQUAINT_FATE_ICON_URL = "https://enka.network/ui/UI_ItemIcon_224.png";

export function PrimogemIcon({ className = "w-5 h-5" }: { className?: string }) {
  const [failed, setFailed] = React.useState(false);

  if (!failed) {
    return (
      <img
        src={PRIMOGEM_ICON_URL}
        alt="Primogem"
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={cn("object-contain select-none", className)}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-label="Primogem"
      className={cn("select-none", className)}
    >
      <defs>
        <linearGradient id="primogem-grad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#93C5FD" />
          <stop offset="50%" stopColor="#E0F2FE" />
          <stop offset="100%" stopColor="#F9A8D4" />
        </linearGradient>
      </defs>
      <path
        d="M12 1.5L14.8 9.2L22.5 12L14.8 14.8L12 22.5L9.2 14.8L1.5 12L9.2 9.2L12 1.5Z"
        fill="url(#primogem-grad)"
        stroke="#60A5FA"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M12 5.5L13.5 10.5L18.5 12L13.5 13.5L12 18.5L10.5 13.5L5.5 12L10.5 10.5L12 5.5Z"
        fill="#FFFFFF"
        fillOpacity="0.65"
      />
    </svg>
  );
}

export function IntertwinedFateIcon({ className = "w-5 h-5" }: { className?: string }) {
  const [failed, setFailed] = React.useState(false);

  if (!failed) {
    return (
      <img
        src={INTERTWINED_FATE_ICON_URL}
        alt="Intertwined Fate"
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={cn("object-contain select-none", className)}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-label="Intertwined Fate"
      className={cn("select-none", className)}
    >
      <defs>
        <linearGradient id="fate-grad" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F472B6" />
          <stop offset="50%" stopColor="#E9D5FF" />
          <stop offset="100%" stopColor="#60A5FA" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="8.5" stroke="url(#fate-grad)" strokeWidth="1.6" fill="url(#fate-grad)" fillOpacity="0.18" />
      <path
        d="M12 4.5L14 10L19.5 12L14 14L12 19.5L10 14L4.5 12L10 10L12 4.5Z"
        fill="url(#fate-grad)"
      />
    </svg>
  );
}

export function AcquaintFateIcon({ className = "w-5 h-5" }: { className?: string }) {
  const [failed, setFailed] = React.useState(false);

  if (!failed) {
    return (
      <img
        src={ACQUAINT_FATE_ICON_URL}
        alt="Acquaint Fate"
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={cn("object-contain select-none", className)}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-label="Acquaint Fate"
      className={cn("select-none", className)}
    >
      <defs>
        <linearGradient id="acquaint-fate-grad" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="50%" stopColor="#BAE6FD" />
          <stop offset="100%" stopColor="#818CF8" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="8.5" stroke="url(#acquaint-fate-grad)" strokeWidth="1.6" fill="url(#acquaint-fate-grad)" fillOpacity="0.18" />
      <path
        d="M12 4.5L14 10L19.5 12L14 14L12 19.5L10 14L4.5 12L10 10L12 4.5Z"
        fill="url(#acquaint-fate-grad)"
      />
    </svg>
  );
}
