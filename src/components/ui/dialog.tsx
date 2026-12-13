"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
}: DialogProps) {
  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="cg-modal-backdrop z-[100] flex items-center justify-center p-4 sm:p-6 overscroll-contain animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onOpenChange(false);
      }}
    >
      {/* Dialog Content */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="genshin-modal relative w-full max-w-2xl max-h-full flex flex-col rounded-2xl overflow-hidden animate-in fade-in-0 zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-7 py-5 border-b border-border/70 bg-muted/20">
          <div>
            <h3 className="font-bold text-xl sm:text-2xl text-foreground tracking-tight">{title}</h3>
            {description && (
              <p className="text-sm sm:text-base text-muted-foreground mt-1">{description}</p>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10 rounded-full"
            onClick={() => onOpenChange(false)}
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </Button>
        </div>
        <div className="p-6 sm:p-7 overflow-y-auto text-base">{children}</div>
      </div>
    </div>,
    document.body
  );
}
