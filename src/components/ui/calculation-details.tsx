import * as React from "react";
import { createPortal } from "react-dom";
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
        className={`inline-flex items-center gap-1 text-[11px] font-medium text-gold-400/90 hover:text-gold-300 transition-colors underline decoration-dotted underline-offset-2 ${className ?? ""}`}
        title="View calculation sources, formulas, and assumptions"
      >
        <HelpCircle className="w-3 h-3 shrink-0" />
        <span>{triggerLabel}</span>
      </button>

      {open && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 sm:p-6 animate-in fade-in duration-150"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Calculation Details: ${meta.methodName}`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden rounded-2xl border border-gold-500/30 bg-[#0c1424] text-foreground shadow-2xl"
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 px-6 py-5 sm:px-7 border-b border-border/70 bg-muted/20 shrink-0">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h3 className="text-xl sm:text-2xl font-semibold tracking-tight text-foreground leading-snug">
                    {meta.methodName}
                  </h3>
                  <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border inline-flex items-center gap-1.5 shrink-0 ${statusConfig.color}`}>
                    <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>{statusConfig.label}</span>
                  </span>
                </div>
                <p className="text-xs sm:text-sm font-mono text-slate-400">
                  Method ID: {meta.methodId} • {meta.version}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Close modal"
                className="p-2 h-auto w-auto text-slate-400 hover:text-foreground shrink-0"
                onClick={() => setOpen(false)}
              >
                <X className="w-5 h-5" />
              </Button>
            </div>

            {/* Modal Body */}
            <div className="p-6 sm:p-7 space-y-5 overflow-y-auto">
              {/* Natural explanation if provided */}
              {explanation && (
                <div className="px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-200 text-sm sm:text-base font-medium leading-relaxed">
                  <p>{explanation}</p>
                </div>
              )}

              {/* Mathematical Formula */}
              <div>
                <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Mathematical Formula
                </span>
                <div className="px-4 py-3.5 rounded-xl bg-black/40 border border-border/60 font-mono text-gold-300 text-sm sm:text-base overflow-x-auto">
                  {meta.formula}
                </div>
              </div>

              {/* Underlying Mechanics */}
              <div>
                <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Game Mechanics &amp; Rules
                </span>
                <p className="text-sm sm:text-[15px] leading-relaxed text-slate-200">
                  {meta.underlyingMechanics}
                </p>
              </div>

              {/* Input Assumptions */}
              {meta.assumptions.length > 0 && (
                <div>
                  <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Assumptions &amp; Baseline Models
                  </span>
                  <ul className="list-disc list-inside space-y-2 text-sm sm:text-[15px] leading-relaxed text-slate-200 pl-1">
                    {meta.assumptions.map((assump, idx) => (
                      <li key={idx}>{assump}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Authoritative Sources */}
              <div className="pt-3 border-t border-border/50">
                <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Source Attribution &amp; Citations
                </span>
                <div className="space-y-2.5">
                  {meta.sources.map((source) => (
                    <div
                      key={source.id}
                      className="p-4 rounded-xl bg-muted/30 border border-border/60 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm sm:text-base font-semibold text-foreground">{source.name}</p>
                          <span className="text-xs font-mono px-2 py-0.5 rounded bg-muted/60 text-slate-300">
                            Priority #{source.priorityRank}
                          </span>
                          {source.isAuthoritative && (
                            <span className="text-xs font-semibold text-emerald-400">Authoritative</span>
                          )}
                        </div>
                        {source.notes && (
                          <p className="text-xs sm:text-sm leading-relaxed text-slate-300">{source.notes}</p>
                        )}
                      </div>
                      {source.url && (
                        <a
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-gold-400 hover:text-gold-300 p-1.5 shrink-0"
                          title="Open source reference"
                          aria-label={`Open ${source.name} reference`}
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Known Limitations */}
              {meta.knownLimitations && (
                <div className="p-3.5 sm:p-4 rounded-xl bg-muted/20 border border-border/50 text-xs sm:text-sm leading-relaxed text-slate-300 flex gap-2.5">
                  <Info className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                  <span><strong className="text-foreground font-semibold">Known Limitations:</strong> {meta.knownLimitations}</span>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 sm:px-7 border-t border-border/60 bg-muted/30 flex items-center justify-between gap-4 shrink-0">
              <span className="flex items-center gap-1.5 font-mono text-xs sm:text-sm text-slate-400">
                <Calendar className="w-4 h-4 shrink-0" /> Last verified: {meta.lastUpdated}
              </span>
              <Button
                type="button"
                variant="outline"
                className="text-sm font-medium px-4 py-2 h-auto"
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
