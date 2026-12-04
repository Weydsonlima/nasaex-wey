"use client";

// "Copiar Órbita" e "Colar Órbita" (spec 0148): levar a estação inteira de uma empresa para outra por um arquivo.
import { useRef, useState } from "react";
import { ClipboardPaste, Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useCopyOrbitaStation, usePasteOrbitaStation } from "../hooks/use-orbita-station";
import { describePackage, missingPackageRefs, stationPackageSchema, type StationPackage } from "../lib/station-package";

const MAX_FILE_BYTES = 2_000_000;

function fileNameOf(sourceName: string | undefined, suffix: string) {
  const slug = (sourceName ?? "estacao")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `orbita-station-${slug || "estacao"}-${new Date().toISOString().slice(0, 10)}${suffix}.json`;
}

function downloadPackage(stationPackage: StationPackage, suffix = "") {
  const blob = new Blob([JSON.stringify(stationPackage, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileNameOf(stationPackage.sourceName, suffix);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : "Tente de novo.");

export function StationPackageFields({ version, onPasted }: { version: number; onPasted: () => void }) {
  const copy = useCopyOrbitaStation();
  const paste = usePasteOrbitaStation();
  const fileInput = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<StationPackage | null>(null);
  const summary = pending ? describePackage(pending) : null;

  const copyStation = () =>
    copy.mutate(undefined, {
      onSuccess: ({ stationPackage, dropped }) => {
        downloadPackage(stationPackage);
        toast.success("Órbita copiada: o arquivo foi baixado.", {
          description: dropped.length ? `Não vão no arquivo (religar no destino): ${dropped.join("; ")}.` : undefined,
        });
      },
      onError: (error) => toast.error("Não deu para copiar a estação.", { description: errorMessage(error) }),
    });

  const readFile = async (file: File) => {
    if (file.size > MAX_FILE_BYTES) return toast.error("Esse arquivo é grande demais para ser uma estação copiada.");
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      return toast.error("Esse arquivo não é uma estação copiada pelo Órbita.");
    }
    const result = stationPackageSchema.safeParse(parsed);
    if (!result.success) {
      return toast.error("Esse arquivo não pode ser colado aqui.", {
        description: `${result.error.issues[0]?.message ?? "Formato desconhecido"}. Ele pode ser de uma versão mais nova do Órbita.`,
      });
    }
    const missing = missingPackageRefs(result.data);
    if (missing.length) return toast.error("O arquivo está incompleto.", { description: missing.slice(0, 3).join("; ") });
    setPending(result.data);
  };

  // Antes de trocar, a estação atual desta empresa vai para um arquivo de segurança: colar ele de volta desfaz (RF-4).
  const confirmPaste = async () => {
    if (!pending) return;
    try {
      const backup = await copy.mutateAsync(undefined);
      downloadPackage(backup.stationPackage, "-antes-de-colar");
    } catch {
      // Empresa sem estação ainda: não há o que guardar.
    }
    paste.mutate(
      { stationPackage: pending, version },
      {
        onSuccess: ({ createdWorkspaces }) => {
          setPending(null);
          toast.success("Órbita colada.", {
            description: createdWorkspaces.length ? `Quadro criado no Workspace: ${createdWorkspaces.join(", ")}.` : "Os quadros do Workspace já existiam e foram reaproveitados.",
          });
          onPasted();
        },
        onError: (error) => toast.error("Não deu para colar a estação.", { description: errorMessage(error) }),
      },
    );
  };

  return (
    <div className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
      <p className="text-sm">Levar para outra empresa</p>
      <p className="text-[11px] text-white/60">
        Copiar baixa um arquivo com tudo o que se vê na estação: planta, setores, cores, placas, móveis e os quadros do Workspace
        (sem os cartões). Em outra empresa, Colar troca a estação inteira pela do arquivo.
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        <Button size="sm" variant="secondary" disabled={copy.isPending} onClick={copyStation}>
          {copy.isPending ? <Loader2 className="animate-spin" /> : <Copy />} Copiar Órbita
        </Button>
        <Button size="sm" variant="secondary" disabled={paste.isPending} onClick={() => fileInput.current?.click()}>
          <ClipboardPaste /> Colar Órbita
        </Button>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void readFile(file);
        }}
      />
      <AlertDialog open={!!pending} onOpenChange={(isOpen) => !isOpen && !paste.isPending && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Colar a estação{summary?.sourceName ? ` de ${summary.sourceName}` : ""}?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <p>A estação desta empresa será trocada inteira pela do arquivo. Antes, a atual é baixada num arquivo de segurança.</p>
                {summary && (
                  <ul className="list-disc space-y-0.5 pl-5">
                    <li>{summary.roomCount} salas e setores{summary.hasSite ? ", com o terreno" : ""}</li>
                    <li>{summary.itemCount} móveis</li>
                    {summary.workspaces.map((workspace) => (
                      <li key={workspace.name}>
                        Quadro &ldquo;{workspace.name}&rdquo; com {workspace.columnCount} colunas (criado se não existir)
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={paste.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={paste.isPending}
              onClick={(event) => {
                event.preventDefault();
                void confirmPaste();
              }}
            >
              {paste.isPending && <Loader2 className="animate-spin" />} Colar e trocar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
