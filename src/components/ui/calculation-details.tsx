import * as React from "react";
import { createPortal } from "react-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CalculationMeta, VerificationStatus } from "@/lib/services/calculation-service";
import {
  HelpCircle,
  ExternalLink,
  ShieldCheck,
  AlertTriangle,
  BookOpen,
  Info,
  Calendar,
  X,
} from "lucide-react";

interface CalculationDetailsProps {
  meta: CalculationMeta;
  explanation?: string;
  triggerLabel?: string;
  className?: string;
}

const STATUS_BADGES: Record<
  VerificationStatus,
  { label: string; color: string; icon: React.ComponentType<{ className?: string }> }
> = {
  VERIFIED: {
    label: "Officially Verified",
    color: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    icon: ShieldCheck,
  },
  CORROBORATED: {
    label: "Peer Corroborated",
    color: "bg-gold-500/15 text-gold-400 border-gold-500/30",
    icon: ShieldCheck,
  },
  EMPIRICAL_SIMULATION: {
    label: "Empirical / Simulated",
    color: "bg-blue-500/15 text-blue-400 border-blue-500/30",
    icon: BookOpen,
  },
  HEURISTIC_ESTIMATE: {
    label: "Heuristic Estimate",
    color: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    icon: AlertTriangle,
  },
  INSUFFICIENT_EVIDENCE: {
    label: "Insufficient Evidence",
    color: "bg-rose-500/15 text-rose-400 border-rose-500/30",
    icon: AlertTriangle,
  },
};

export function CalculationDetailsTrigger({
  meta,
  explanation,
  triggerLabel = "How was this calculated?",
  className,
}: CalculationDetailsProps) {
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const statusConfig = STATUS_BADGES[meta.verificationStatus] ?? STATUS_BADGES.VERIFIED;
  const StatusIcon = statusConfig.icon;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-1.5 text-xs font-semibold text-gold-300 hover:text-gold-200 transition-colors underline decoration-dotted underline-offset-2 ${className ?? ""}`}
        title="View calculation sources, formulas, and assumptions"
      >
        <HelpCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{triggerLabel}</span>
      </button>

      {open && typeof document !== "undefined" && createPortal(
        <div
          className="cg-modal-backdrop z-[100] flex items-center justify-center p-4 sm:p-6 overscroll-contain animate-in fade-in duration-150"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Calculation Details: ${meta.methodName}`}
            className="genshin-modal w-full max-w-6xl max-h-full flex flex-col rounded-2xl text-foreground shadow-2xl overflow-hidden"
          >
            {/* Modal Header */}
            <div className="shrink-0 flex items-center justify-between px-7 py-5 border-b border-border/70 bg-muted/20">
              <div className="space-y-1.5 min-w-0 pr-4">
                <div className="flex items-center gap-3 flex-wrap">
                  <h3 className="font-bold text-3xl sm:text-4xl text-foreground leading-tight">
                    {meta.methodName}
                  </h3>
                  <span className={`text-base font-semibold px-4 py-1 rounded-full border flex items-center gap-1.5 shrink-0 ${statusConfig.color}`}>
                    <StatusIcon className="w-4 h-4 shrink-0" />
                    <span>{statusConfig.label}</span>
                  </span>
                </div>
                <p className="text-base sm:text-lg text-muted-foreground font-mono">
                  Method ID: {meta.methodId} • {meta.version}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-11 w-11 p-0 text-muted-foreground hover:text-foreground shrink-0"
                onClick={() => setOpen(false)}
              >
                <X className="w-6 h-6" />
              </Button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 min-h-0 p-6 sm:p-8 overflow-y-auto text-lg sm:text-[19px] space-y-7">
              {/* Natural explanation if provided */}
              {explanation && (
                <div className="p-5 sm:p-6 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200 text-xl sm:text-2xl leading-relaxed">
                  <p className="font-medium">{explanation}</p>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-7 sm:gap-9">
                {/* Left Column: Formula, Mechanics, Limitations */}
                <div className="space-y-6">
                  {/* Mathematical Formula */}
                  <div className="space-y-2.5">
                    <span className="font-bold text-muted-foreground uppercase text-base tracking-wider block">
                      Mathematical Formula
                    </span>
                    <div className="p-5 rounded-xl bg-black/40 border border-border/60 font-mono text-gold-300 text-lg sm:text-xl break-words leading-relaxed">
                      {meta.formula}
                    </div>
                  </div>

                  {/* Underlying Mechanics */}
                  <div className="space-y-2.5">
                    <span className="font-bold text-muted-foreground uppercase text-base tracking-wider block">
                      Game Mechanics &amp; Rules
                    </span>
                    <p className="text-muted-foreground text-lg sm:text-[19px] leading-relaxed">
                      {meta.underlyingMechanics}
                    </p>
                  </div>

                  {/* Known Limitations */}
                  {meta.knownLimitations && (
                    <div className="p-5 rounded-xl bg-muted/20 border border-border/50 text-base sm:text-lg text-muted-foreground flex gap-3 leading-relaxed">
                      <Info className="w-5 h-5 shrink-0 text-amber-400 mt-1" />
                      <span><strong>Known Limitations:</strong> {meta.knownLimitations}</span>
                    </div>
                  )}
                </div>

                {/* Right Column: Assumptions & Authoritative Sources */}
                <div className="space-y-6">
                  {/* Input Assumptions */}
                  {meta.assumptions.length > 0 && (
                    <div className="space-y-2.5">
                      <span className="font-bold text-muted-foreground uppercase text-base tracking-wider block">
                        Assumptions &amp; Baseline Models
                      </span>
                      <ul className="list-disc list-inside space-y-3 text-muted-foreground/90 text-lg sm:text-[19px] pl-1">
                        {meta.assumptions.map((assump, idx) => (
                          <li key={idx} className="leading-relaxed">{assump}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Authoritative Sources */}
                  <div className="space-y-3 pt-2 border-t border-border/50 lg:border-t-0 lg:pt-0">
                    <span className="font-bold text-muted-foreground uppercase text-base tracking-wider block">
                      Source Attribution &amp; Citations
                    </span>
                    <div className="space-y-4">
                      {meta.sources.map((source) => (
                        <div
                          key={source.id}
                          className="p-5 rounded-xl bg-muted/30 border border-border/60 flex items-start justify-between gap-3"
                        >
                          <div className="space-y-2 min-w-0">
                            <div className="flex items-center gap-2.5 flex-wrap">
                              <p className="font-bold text-lg sm:text-xl text-foreground">{source.name}</p>
                              <span className="text-sm font-mono px-2.5 py-0.5 rounded bg-muted/60 text-muted-foreground">
                                Priority #{source.priorityRank}
                              </span>
                              {source.isAuthoritative && (
                                <span className="text-sm font-semibold text-emerald-400">Authoritative</span>
                              )}
                            </div>
                            {source.notes && (
                              <p className="text-base sm:text-[17px] text-muted-foreground leading-relaxed">{source.notes}</p>
                            )}
                          </div>
                          {source.url && (
                            <a
                              href={source.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-gold-400 hover:text-gold-300 p-1.5 shrink-0"
                              title="Open source reference"
                            >
                              <ExternalLink className="w-5 h-5" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="shrink-0 px-7 py-4 border-t border-border/60 bg-muted/30 flex items-center justify-between text-base sm:text-lg text-muted-foreground">
              <span className="flex items-center gap-2 font-mono">
                <Calendar className="w-5 h-5 shrink-0" /> Last verified: {meta.lastUpdated}
              </span>
              <Button
                variant="outline"
                size="sm"
                className="h-11 px-7 text-base font-medium"
                onClick={() => setOpen(false)}
              >
                Close
              </Button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
