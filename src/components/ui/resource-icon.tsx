import * as React from "react";
import { Coins, Package, Gem, Sparkles, BookOpen, Crown, Zap, Wind } from "lucide-react";
import { cn } from "@/lib/utils";
import { getResourceById } from "@/lib/data/resources";

/**
 * Official Genshin Impact item icon filenames for core resources.
 * Uses gi.yatta.moe/assets/UI as primary (covers all 1.0–6.x materials) with automatic
 * fallback to enka.network/ui and finally a Lucide icon if offline.
 */
const CORE_ICON_FILENAMES: Record<string, string> = {
  mora: "UI_ItemIcon_202.png",
  primogems: "UI_ItemIcon_201.png",
  "intertwined-fate": "UI_ItemIcon_223.png",
  "acquaint-fate": "UI_ItemIcon_224.png",
  "heros-wit": "UI_ItemIcon_104003.png",
  "adventurers-experience": "UI_ItemIcon_104002.png",
  "wanderers-advice": "UI_ItemIcon_104001.png",
  "crown-of-insight": "UI_ItemIcon_104319.png",
};

const LUCIDE_FALLBACK: Record<string, React.ComponentType<{ className?: string }>> = {
  Coins,
  Package,
  Gem,
  Sparkles,
  BookOpen,
  Crown,
  Zap,
  Wind,
};

function buildCandidateUrls(resourceId: string, iconUrl?: string): string[] {
  const candidates: string[] = [];
  const pushUnique = (u: string | undefined) => {
    if (u && !candidates.includes(u)) candidates.push(u);
  };

  const rawUrl = iconUrl || getResourceById(resourceId)?.iconUrl;
  const filenameFromUrl = rawUrl?.match(/(UI_ItemIcon_[^/?#]+\.png)/i)?.[1];
  const filename = filenameFromUrl || CORE_ICON_FILENAMES[resourceId];

  if (filename) {
    pushUnique(`https://gi.yatta.moe/assets/UI/${filename}`);
    pushUnique(`https://enka.network/ui/${filename}`);
  }
  pushUnique(rawUrl);

  return candidates;
}

export interface ResourceIconProps {
  resourceId: string;
  name?: string;
  iconUrl?: string;
  fallbackIcon?: string;
  className?: string;
}

export function ResourceIcon({
  resourceId,
  name,
  iconUrl,
  fallbackIcon = "Package",
  className = "w-6 h-6",
}: ResourceIconProps) {
  const candidates = React.useMemo(
    () => buildCandidateUrls(resourceId, iconUrl),
    [resourceId, iconUrl]
  );

  const [attemptIdx, setAttemptIdx] = React.useState(0);

  React.useEffect(() => {
    setAttemptIdx(0);
  }, [resourceId, iconUrl]);

  const currentUrl = candidates[attemptIdx];

  if (!currentUrl) {
    const Fallback = LUCIDE_FALLBACK[fallbackIcon] ?? Package;
    return <Fallback className={cn(className, "shrink-0")} aria-hidden="true" />;
  }

  return (
    <img
      src={currentUrl}
      alt={name ?? resourceId}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setAttemptIdx((i) => i + 1)}
      className={cn("object-contain shrink-0 select-none drop-shadow-sm", className)}
    />
  );
}
