import * as React from "react";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Star, Sword, Shield } from "lucide-react";

/** Weapon image with a sword-icon fallback if the URL is missing or fails. */
export function WeaponIcon({
  src,
  alt,
  className,
  iconClassName,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  iconClassName?: string;
}) {
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => setFailed(false), [src]);

  if (!src || failed) {
    return (
      <div className={cn("bg-muted/60 flex items-center justify-center shrink-0", className)}>
        <Sword className={cn("text-muted-foreground", iconClassName)} />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      className={cn("object-contain bg-muted/40 p-1 shrink-0", className)}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

export interface WeaponCardProps {
  name: string;
  weaponType: string;
  rarity: number;
  iconUrl?: string;
  secondaryStatType?: string;
  secondaryStatValue?: string | null;
  baseAtk?: number | null;
  isOwned: boolean;
  level?: number;
  ascension?: number;
  refinement?: number;
  equippedCharacterName?: string | null;
  onClick?: () => void;
  className?: string;
}

export const WeaponCard = React.memo(function WeaponCard({
  name,
  weaponType,
  rarity,
  iconUrl,
  secondaryStatType,
  secondaryStatValue,
  baseAtk,
  isOwned,
  level = 1,
  ascension = 0,
  refinement = 1,
  equippedCharacterName,
  onClick,
  className,
}: WeaponCardProps) {
  const isFiveStar = rarity >= 5;
  const isFourStar = rarity === 4;

  const bannerGradient = isFiveStar
    ? "bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-600"
    : isFourStar
      ? "bg-gradient-to-r from-purple-400 via-fuchsia-400 to-purple-600"
      : "bg-gradient-to-r from-sky-400 via-blue-400 to-sky-600";

  const cardTint = isFiveStar
    ? "border-amber-500/30 bg-gradient-to-b from-amber-500/5 via-card to-card hover:border-amber-500/60 hover:shadow-gold-sm"
    : isFourStar
      ? "border-purple-500/30 bg-gradient-to-b from-purple-500/5 via-card to-card hover:border-purple-500/60"
      : "border-sky-500/30 bg-gradient-to-b from-sky-500/5 via-card to-card hover:border-sky-500/60";

  const starColor = isFiveStar
    ? "text-amber-500"
    : isFourStar
      ? "text-purple-400"
      : "text-sky-400";

  return (
    <Card
      onClick={onClick}
      className={cn(
        "group relative overflow-hidden rounded-xl cursor-pointer transition-all duration-300 hover:-translate-y-1 flex flex-col justify-between",
        cardTint,
        !isOwned && "opacity-85 hover:opacity-100",
        className
      )}
    >
      {/* Top Banner Indicator */}
      <div className={cn("h-1.5 w-full shrink-0", bannerGradient)} />

      <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
        <div className="space-y-2.5">
          {/* Header: Artwork + Name + Type */}
          <div className="flex items-start gap-3">
            <WeaponIcon
              src={iconUrl}
              alt={name}
              className="w-14 h-14 rounded-xl border border-border/60"
              iconClassName="w-6 h-6"
            />
            <div className="min-w-0 flex-1">
              <h4 className="font-bold text-sm sm:text-base tracking-tight text-foreground group-hover:text-gold-500 transition-colors leading-snug line-clamp-2">
                {name}
              </h4>
              <div className="flex items-center flex-wrap gap-1.5 mt-1">
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-mono">
                  {weaponType}
                </Badge>
                {isOwned ? (
                  <Badge variant="gold" className="text-[10px] px-1.5 py-0">
                    Owned
                  </Badge>
                ) : (
                  <span className="text-[10px] text-muted-foreground">Unowned</span>
                )}
              </div>
            </div>
          </div>

          {/* Rarity Stars & Secondary Stat */}
          <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 gap-2">
            <div className="flex items-center gap-0.5 shrink-0" aria-label={`${rarity} star`}>
              {Array.from({ length: Math.min(5, Math.max(1, rarity)) }).map((_, i) => (
                <Star key={i} className={cn("w-3.5 h-3.5 fill-current", starColor)} />
              ))}
            </div>
            <span className="text-[11px] truncate text-right" title={secondaryStatType || "None"}>
              {secondaryStatType ? (
                <>
                  {secondaryStatType}
                  {secondaryStatValue ? (
                    <span className="font-mono text-foreground ml-1">{secondaryStatValue}</span>
                  ) : null}
                </>
              ) : baseAtk ? (
                <span className="font-mono">ATK {baseAtk}</span>
              ) : (
                "No Substat"
              )}
            </span>
          </div>
        </div>

        {/* Progression & Equipment Footer */}
        <div className="pt-2 border-t border-border/60 space-y-1.5 text-xs">
          {isOwned ? (
            <>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-foreground">
                  Lv. <span className="font-mono">{level}</span>
                  <span className="text-muted-foreground">/90 · A{ascension}</span>
                </span>
                <span className="px-2 py-0.5 rounded bg-muted font-mono font-medium text-[11px]">
                  R{refinement}
                </span>
              </div>
              {equippedCharacterName ? (
                <div className="flex items-center gap-1.5 text-[11px] text-gold-600 dark:text-gold-400 font-medium truncate">
                  <Shield className="w-3 h-3 shrink-0" />
                  <span className="truncate">Equipped · {equippedCharacterName}</span>
                </div>
              ) : (
                <div className="text-[11px] text-muted-foreground truncate">
                  Not equipped
                </div>
              )}
            </>
          ) : (
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>{baseAtk ? `Base ATK ${baseAtk}` : "Catalog Entry"}</span>
              <span className="text-gold-600 dark:text-gold-400 font-medium">View Details →</span>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
});
