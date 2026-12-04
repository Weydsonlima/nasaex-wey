"use client";

// Peças do visual de jogo da estação (spec 0131, RF-45 e D-11): vidro escuro, borda com brilho, selo no título e botões
// arredondados. Só tokens do tema; o brilho vem da cor primária com transparência.
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

const GLOW = "shadow-[0_0_24px_-4px_color-mix(in_oklab,var(--primary)_70%,transparent)]";

/** Moldura de painel: vidro escuro com borda brilhante e, se houver, o selo do título encaixado no topo. */
export function GamePanel({ title, className, children, ...props }: HTMLAttributes<HTMLDivElement> & { title?: ReactNode }) {
  return (
    <div className={cn("relative rounded-3xl border border-primary/60 bg-background/70 p-5 backdrop-blur-xl", GLOW, title && "pt-8", className)} {...props}>
      {title && (
        <div className="absolute -top-4 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-primary/70 bg-primary px-6 py-1.5 text-sm font-extrabold uppercase tracking-wide text-primary-foreground shadow-lg">
          {title}
        </div>
      )}
      {children}
    </div>
  );
}

/** Selo pequeno (rótulo de seção ou de tipo). */
export function GameBadge({ className, children }: { className?: string; children: ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-full border border-primary/50 bg-primary/15 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-primary", className)}>{children}</span>;
}

/** Botão em pílula com borda brilhante, como os das telas de jogo. */
export function GameButton({ className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-full border border-primary/60 bg-primary/15 px-5 py-2.5 text-sm font-bold text-foreground transition hover:bg-primary/30 disabled:pointer-events-none disabled:opacity-50",
        GLOW,
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/** Linha de destaque: ícone redondo, número grande e legenda (como os prêmios das referências). */
export function GameStat({ icon, value, label }: { icon: ReactNode; value: ReactNode; label: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-primary/40 bg-background/50 px-3 py-2">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/20 text-primary">{icon}</span>
      <span className="min-w-0">
        <span className="block text-lg font-extrabold leading-tight">{value}</span>
        <span className="block truncate text-xs text-muted-foreground">{label}</span>
      </span>
    </div>
  );
}
