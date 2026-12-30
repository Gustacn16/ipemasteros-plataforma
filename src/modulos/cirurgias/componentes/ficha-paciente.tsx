"use client";

import { CheckIcon } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";
import { ChipSituacao } from "@/componentes/chip-situacao";
import { Button } from "@/componentes/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/componentes/ui/dialog";
import { Input } from "@/componentes/ui/input";
import { Label } from "@/componentes/ui/label";
import type { EstadoAcao } from "@/lib/acoes";
import { formatarReais } from "@/lib/dinheiro";
import { cn } from "@/lib/utils";
import { avisar } from "@/modulos/tarefas/componentes/avisar";
import { definirDataAcao, marcarPassoAcao, marcarRealizadaAcao, salvarRecebidoAcao } from "../acoes/cirurgias";
import { PASSOS, ROTULO_PASSO, ROTULO_SITUACAO, TOM_SITUACAO, rotuloDia, textoDias, type Passo } from "../regras/cirurgia";
import type { DataNaTela, Paciente } from "../servicos/cirurgias";
import { EscolhaData } from "./escolha-data";

const dataCurta = (dia: string) => dia.split("-").reverse().join("/");

/** Painel lateral do paciente: situação, checklist, pagamento e data. */
export function FichaPaciente({ paciente: p, datas, hoje, podeGerenciar, fechar }: { paciente: Paciente; datas: DataNaTela[]; hoje: string; podeGerenciar: boolean; fechar: () => void }) {
  const [pendente, iniciar] = useTransition();
  const [checklist, marcarNaTela] = useOptimistic(p.checklist, (atual, m: { passo: Passo; feito: boolean }) => ({ ...atual, [m.passo]: m.feito }));
  const [recebido, setRecebido] = useState(p.valores ? formatarReais(p.valores.recebido).replace(/^R\$\s*/, "") : "");
  const realizada = p.situacao === "realizada";
  const livres = datas.filter((d) => d.livres > 0 && d.dia >= hoje && d.id !== p.dataId);
  const executar = (acao: () => Promise<EstadoAcao>) => iniciar(async () => void avisar(await acao()));

  return (
    <Dialog open onOpenChange={(abrir) => !abrir && fechar()}>
      <DialogContent className="top-0 right-0 left-auto h-dvh w-full max-w-full translate-x-0 translate-y-0 content-start gap-5 overflow-y-auto rounded-none p-6 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="pr-8 text-xl font-semibold">{p.nome}</DialogTitle>
          <DialogDescription>
            {p.tipo} · {p.dia ? `${rotuloDia(p.dia)} (${textoDias(p.dias!)})` : "sem data de cirurgia"}
            <br />
            Venda de {dataCurta(p.dataVenda)}
            {p.whatsapp && ` · WhatsApp ${p.whatsapp}`}
          </DialogDescription>
        </DialogHeader>

        <div className="bg-muted/50 flex flex-wrap items-center justify-between gap-2 rounded-lg p-3">
          <ChipSituacao tom={TOM_SITUACAO[p.situacao]}>{ROTULO_SITUACAO[p.situacao]}</ChipSituacao>
          {p.valores && <span className="text-muted-foreground text-sm">Falta pagar {formatarReais(p.valores.falta)}</span>}
        </div>

        <section className="grid gap-2">
          <h3 className="font-semibold">Preparo para a cirurgia</h3>
          {PASSOS.map((passo) => {
            const feito = checklist[passo];
            return (
              <button
                key={passo}
                type="button"
                role="checkbox"
                aria-checked={feito}
                disabled={!podeGerenciar}
                onClick={() =>
                  iniciar(async () => {
                    marcarNaTela({ passo, feito: !feito });
                    avisar(await marcarPassoAcao(p.vendaId, passo, !feito));
                  })
                }
                className="bg-card hover:border-primary/60 focus-visible:ring-ring/50 flex min-h-11 items-center gap-3 rounded-lg border px-3 text-left outline-none focus-visible:ring-3"
              >
                <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-md border", feito ? "bg-sucesso border-sucesso text-background" : "border-muted-foreground")}>
                  {feito && <CheckIcon className="size-3.5" />}
                </span>
                <span className="flex-1">{ROTULO_PASSO[passo]}</span>
                {passo === "entradaPaga" && <span className="text-muted-foreground text-xs">Vem da venda</span>}
              </button>
            );
          })}
        </section>

        {p.valores && podeGerenciar && (
          <form
            className="grid gap-1.5"
            onSubmit={(ev) => {
              ev.preventDefault();
              executar(() => salvarRecebidoAcao(p.vendaId, recebido));
            }}
          >
            <Label htmlFor="c-recebido">Já recebido (de {formatarReais(p.valores.total)})</Label>
            <div className="flex gap-2">
              <Input id="c-recebido" inputMode="decimal" value={recebido} onChange={(ev) => setRecebido(ev.target.value)} />
              <Button type="submit" variant="outline" disabled={pendente}>
                Salvar
              </Button>
            </div>
          </form>
        )}

        {podeGerenciar && !realizada && (
          <section className="grid gap-2">
            <h3 className="font-semibold">{p.dia ? "Trocar a data" : "Reservar uma data"}</h3>
            {p.previsao && <p className="text-muted-foreground text-sm">Na venda, a entrega está marcada para {dataCurta(p.previsao)}.</p>}
            <EscolhaData datas={livres} escolhida={null} desabilitado={pendente} aoEscolher={(id) => executar(() => definirDataAcao(p.vendaId, id))} />
            {p.dia && (
              <>
                <p className="text-muted-foreground text-xs">Só aparecem datas com vaga. A vaga antiga volta a ficar livre.</p>
                <Button type="button" variant="ghost" size="sm" className="justify-self-start" disabled={pendente} onClick={() => confirm("Deixar este paciente sem data?") && executar(() => definirDataAcao(p.vendaId, null))}>
                  Deixar sem data
                </Button>
              </>
            )}
          </section>
        )}

        {podeGerenciar && (realizada || p.dias === null || p.dias <= 0) && (
          <Button type="button" variant={realizada ? "outline" : "default"} disabled={pendente} onClick={() => executar(() => marcarRealizadaAcao(p.vendaId, !realizada))}>
            {realizada ? "Desfazer: ainda não foi realizada" : "Marcar cirurgia como realizada"}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
