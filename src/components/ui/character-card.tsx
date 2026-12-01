import * as React from "react";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ElementIcon } from "@/components/ui/element-icon";
import { Star, Shield, Zap } from "lucide-react";

export type ElementType = "Pyro" | "Hydro" | "Anemo" | "Electro" | "Dendro" | "Cryo" | "Geo";
export type WeaponType = "Sword" | "Claymore" | "Polearm" | "Bow" | "Catalyst";

export interface CharacterCardProps {
  id: string;
  name: string;
  title?: string;
  element: ElementType;
  weaponType: WeaponType;
  rarity: 4 | 5;
  level?: number;
  constellation?: number;
  avatarUrl?: string;
  isTarget?: boolean;
  onClick?: () => void;
  className?: string;
}

export const CharacterCard = React.memo(function CharacterCard({
  id,
  name,
  title,
  element,
  weaponType,
  rarity,
  level = 1,
  constellation = 0,
  isTarget = false,
  onClick,
  className,
}: CharacterCardProps) {
  const elementBadgeVariant = element.toLowerCase() as
    | "pyro"
    | "hydro"
    | "anemo"
    | "electro"
    | "dendro"
    | "cryo"
    | "geo";

  const isFiveStar = rarity === 5;

  return (
    <Card
      onClick={onClick}
      className={cn(
        "group relative overflow-hidden rounded-xl cursor-pointer transition-all duration-300 hover:-translate-y-1 flex flex-col h-full",
        isFiveStar
          ? "border-amber-500/30 bg-gradient-to-b from-amber-500/5 via-card to-card hover:border-amber-500/60 hover:shadow-gold-sm"
          : "border-purple-500/30 bg-gradient-to-b from-purple-500/5 via-card to-card hover:border-purple-500/60",
        isTarget && "ring-2 ring-gold-500 ring-offset-2 ring-offset-background",
        className
      )}
    >
      {/* Top Banner Indicator */}
      <div
        className={cn(
          "h-1.5 w-full shrink-0",
          isFiveStar
            ? "bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-600"
            : "bg-gradient-to-r from-purple-400 via-fuchsia-400 to-purple-600"
        )}
      />

      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-start justify-between gap-2">
            <h4 className="font-bold text-base tracking-tight text-foreground group-hover:text-gold-500 transition-colors leading-snug min-w-0">
              {name}
            </h4>
            <Badge variant={elementBadgeVariant} className="text-[11px] capitalize flex items-center gap-1 pl-1.5 pr-2 py-0.5 shrink-0">
              <ElementIcon element={element} size="xs" />
              <span>{element}</span>
            </Badge>
          </div>
          {title && (
            <p className="text-xs text-muted-foreground italic leading-snug w-full" title={title}>
              {title}
            </p>
          )}
        </div>

        {/* Bottom-anchored details: Rarity, Weapon Type, and Progression */}
        <div className="mt-auto space-y-2.5 pt-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <div className="flex items-center gap-1">
              {Array.from({ length: rarity }).map((_, i) => (
                <Star
                  key={i}
                  className={cn(
                    "w-3.5 h-3.5 fill-current",
                    isFiveStar ? "text-amber-500" : "text-purple-400"
                  )}
                />
              ))}
            </div>
            <span className="font-mono text-xs">{weaponType}</span>
          </div>

          <div className="pt-2 border-t border-border/60 flex items-center justify-between text-xs">
            <span className="font-semibold text-foreground">
              Lv. <span className="font-mono">{level}</span>
              <span className="text-muted-foreground">/90</span>
            </span>
            <span className="px-2 py-0.5 rounded bg-muted font-mono font-medium text-[11px]">
              C{constellation}
            </span>
          </div>
        </div>
      </div>
    </Card>
  );
});
