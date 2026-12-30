"use client";

import { cn } from "@/lib/utils";
import { rotuloDia } from "../regras/cirurgia";

type Opcao = { id: string; dia: string; descricao: string; livres: number };

/** Botões com as datas que têm vaga. `comSemData` inclui "Definir depois". */
export function EscolhaData({
  datas,
  escolhida,
  aoEscolher,
  comSemData = false,
  desabilitado,
}: {
  datas: Opcao[];
  escolhida: string | null;
  aoEscolher: (id: string | null) => void;
  comSemData?: boolean;
  desabilitado?: boolean;
}) {
  const estilo = (ligada: boolean) =>
    cn(
      "grid min-h-14 content-center rounded-lg border px-3 py-1.5 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60",
      ligada ? "border-primary bg-primary/10" : "bg-card hover:border-primary/60",
    );
  if (datas.length === 0 && !comSemData) return <p className="text-muted-foreground text-sm">Nenhuma outra data com vaga.</p>;
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {comSemData && (
        <button type="button" aria-pressed={!escolhida} disabled={desabilitado} onClick={() => aoEscolher(null)} className={estilo(!escolhida)}>
          <span className="text-sm font-medium">Definir depois</span>
          <span className="text-muted-foreground text-xs">Fica sem data</span>
        </button>
      )}
      {datas.map((d) => (
        <button key={d.id} type="button" aria-pressed={d.id === escolhida} disabled={desabilitado} onClick={() => aoEscolher(d.id)} className={estilo(d.id === escolhida)}>
          <span className="text-sm font-medium">{rotuloDia(d.dia)}</span>
          <span className="text-muted-foreground truncate text-xs">
            {d.livres > 0 ? `${d.livres} ${d.livres === 1 ? "vaga" : "vagas"}` : "Data atual"} · {d.descricao}
          </span>
        </button>
      ))}
    </div>
  );
}
