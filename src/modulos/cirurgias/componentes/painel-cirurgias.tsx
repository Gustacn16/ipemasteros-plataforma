"use client";

import { CalendarDaysIcon, CalendarPlusIcon, CheckCircle2Icon, PencilIcon, PlusIcon, UsersIcon, WalletIcon } from "lucide-react";
import { useCallback, useState, useTransition } from "react";
import { CabecalhoPagina } from "@/componentes/cabecalho-pagina";
import { CartaoNumero } from "@/componentes/cartao-numero";
import { ChipSituacao } from "@/componentes/chip-situacao";
import { EstadoVazio } from "@/componentes/estado-vazio";
import { CLASSE_TEXTO_TOM } from "@/componentes/regras-visuais";
import { Button } from "@/componentes/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/componentes/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/componentes/ui/table";
import { formatarReais } from "@/lib/dinheiro";
import { cn } from "@/lib/utils";
import { FormularioVenda, type OpcoesVenda } from "@/modulos/comercial/componentes/formulario-venda";
import { avisar } from "@/modulos/tarefas/componentes/avisar";
import { definirDataAcao } from "../acoes/cirurgias";
import { PASSOS, ROTULO_PASSO, ROTULO_SITUACAO, TOM_SITUACAO, rotuloDia, textoDias } from "../regras/cirurgia";
import type { DataNaTela, Paciente, PainelCirurgias as Dados } from "../servicos/cirurgias";
import { FichaPaciente } from "./ficha-paciente";
import { FormularioData } from "./formulario-data";

const oQueFalta = (p: Paciente) => (p.pendencias.length === 0 ? "Nada pendente" : p.pendencias.map((x) => ROTULO_PASSO[x]).join(", "));
/** No cartão da data: "Pronto", "Urgente" ou "3 de 6". */
const etiqueta = (p: Paciente) => (p.situacao === "em_preparo" ? `${PASSOS.length - p.pendencias.length} de ${PASSOS.length}` : ROTULO_SITUACAO[p.situacao]);

const FILTROS = [
  { id: "a_operar", rotulo: "Com data" },
  { id: "sem_data", rotulo: "Sem data" },
  { id: "realizada", rotulo: "Realizadas" },
] as const;
type Filtro = (typeof FILTROS)[number]["id"];
const doFiltro = (p: Paciente, f: Filtro) => (f === "a_operar" ? p.situacao !== "sem_data" && p.situacao !== "realizada" : p.situacao === f);

/** `venda` = data já escolhida (ou nenhuma); `reserva` = vaga livre clicada. */
type Aberto = { tipo: "ficha"; vendaId: string } | { tipo: "venda"; dataId?: string } | { tipo: "reserva"; data: DataNaTela } | { tipo: "data"; data: DataNaTela | null };

type Props = {
  dados: Dados;
  podeGerenciar: boolean;
  podeGerenciarDatas: boolean;
  /** Nulo para quem não registra venda. */
  opcoesVenda: OpcoesVenda | null;
};

export function PainelCirurgias({ dados, podeGerenciar, podeGerenciarDatas, opcoesVenda }: Props) {
  const { pacientes, datas, hoje } = dados;
  const [aba, setAba] = useState<"datas" | "pacientes">("datas");
  const [filtro, setFiltro] = useState<Filtro>("a_operar");
  const [passadas, setPassadas] = useState(false);
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const fechar = useCallback(() => setAberto(null), []);
  const abrirFicha = (p: Paciente) => setAberto({ tipo: "ficha", vendaId: p.vendaId });

  const futuras = datas.filter((d) => d.dia >= hoje);
  const antigas = datas.filter((d) => d.dia < hoje);
  const proximaVaga = futuras.find((d) => d.livres > 0);
  const ativos = pacientes.filter((p) => p.situacao !== "realizada");
  const comData = ativos.filter((p) => p.situacao !== "sem_data");
  const semData = pacientes.filter((p) => p.situacao === "sem_data");
  const resolver = comData.filter((p) => p.situacao !== "pronto").slice(0, 6);
  const comValor = comData.filter((p) => p.valores);
  const aReceber = comValor.reduce((s, p) => s + Math.round(Number(p.valores!.falta) * 100), 0) / 100;
  const visiveis = pacientes.filter((p) => doFiltro(p, filtro));
  const naFicha = aberto?.tipo === "ficha" ? pacientes.find((p) => p.vendaId === aberto.vendaId) : undefined;

  const abas = [
    { id: "datas", rotulo: "Datas" },
    { id: "pacientes", rotulo: "Pacientes" },
  ] as const;

  return (
    <div className="grid min-w-0 gap-6">
      <CabecalhoPagina
        titulo="Cirurgias"
        descricao="Pacientes de transplante, datas com vaga e o preparo de cada um."
        acoes={
          <>
            {podeGerenciarDatas && (
              <Button variant="outline" onClick={() => setAberto({ tipo: "data", data: null })}>
                <CalendarPlusIcon /> Nova data
              </Button>
            )}
            {opcoesVenda && (
              <Button onClick={() => setAberto({ tipo: "venda", dataId: proximaVaga?.id })}>
                <PlusIcon /> Registrar venda
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <CartaoNumero rotulo="Vagas livres" icone={UsersIcon} valor={futuras.reduce((n, d) => n + d.livres, 0)} />
        <CartaoNumero rotulo="Próxima vaga" icone={CalendarDaysIcon} valor={proximaVaga ? rotuloDia(proximaVaga.dia) : "Nenhuma"} />
        <CartaoNumero rotulo="Prontos para operar" icone={CheckCircle2Icon} valor={ativos.filter((p) => p.situacao === "pronto").length} />
        {(comValor.length > 0 || opcoesVenda) && (
          <CartaoNumero rotulo="Falta receber" icone={WalletIcon} valor={formatarReais(aReceber).replace(/,00$/, "")}>
            {comValor.length < comData.length ? "Só dos seus pacientes com data" : "Dos pacientes com data"}
          </CartaoNumero>
        )}
      </div>

      <div className="flex gap-1 border-b">
        {abas.map((a) => (
          <button
            key={a.id}
            type="button"
            aria-pressed={aba === a.id}
            onClick={() => setAba(a.id)}
            className={cn(
              "-mb-px min-h-11 border-b-2 px-4 text-sm",
              aba === a.id ? "border-primary font-medium" : "text-muted-foreground hover:text-foreground border-transparent",
            )}
          >
            {a.rotulo}
          </button>
        ))}
      </div>

      {aba === "datas" ? (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <section aria-label="Datas de cirurgia" className="grid gap-3">
            {futuras.length === 0 && <EstadoVazio icone={CalendarDaysIcon} titulo="Nenhuma data de cirurgia pela frente" descricao="Crie as datas em que a equipe opera." />}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-3">
              {(passadas ? datas : futuras).map((d) => (
                <article key={d.id} className="bg-card grid content-start gap-2.5 rounded-xl border p-3.5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-semibold">{rotuloDia(d.dia)}</h2>
                      <span className="flex items-center gap-1 text-xs">
                        <span className={d.livres > 0 && d.dia >= hoje ? "text-informacao font-medium" : "text-muted-foreground"}>
                          {d.dia < hoje ? "Passou" : d.livres > 0 ? `${d.livres} ${d.livres === 1 ? "livre" : "livres"}` : "Lotada"}
                        </span>
                        {podeGerenciarDatas && (
                          <Button variant="ghost" size="icon-sm" aria-label={`Editar ${rotuloDia(d.dia)}`} onClick={() => setAberto({ tipo: "data", data: d })}>
                            <PencilIcon />
                          </Button>
                        )}
                      </span>
                    </div>
                    <p className="text-muted-foreground text-xs">{d.descricao}</p>
                  </div>
                  {pacientes
                    .filter((p) => p.dataId === d.id)
                    .map((p) => (
                      <button key={p.vendaId} type="button" onClick={() => abrirFicha(p)} className="bg-muted/50 hover:border-primary/60 flex min-h-11 items-center justify-between gap-2 rounded-lg border px-3 text-left text-sm">
                        <span className="truncate font-medium">{p.nome}</span>
                        <span className={cn("shrink-0 text-xs", CLASSE_TEXTO_TOM[TOM_SITUACAO[p.situacao]])}>{etiqueta(p)}</span>
                      </button>
                    ))}
                  {d.dia >= hoje &&
                    Array.from({ length: d.livres }, (_, i) => (
                      <button
                        key={i}
                        type="button"
                        disabled={!podeGerenciar}
                        onClick={() => setAberto({ tipo: "reserva", data: d })}
                        className="text-informacao border-primary/50 hover:bg-primary/10 flex min-h-11 items-center justify-between gap-2 rounded-lg border border-dashed px-3 text-left text-sm font-medium"
                      >
                        Vaga livre
                        {podeGerenciar && <span className="text-xs font-normal">Reservar</span>}
                      </button>
                    ))}
                </article>
              ))}
            </div>
            {antigas.length > 0 && (
              <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setPassadas(!passadas)}>
                {passadas ? "Esconder datas passadas" : `Ver datas passadas (${antigas.length})`}
              </Button>
            )}
          </section>

          <aside className="grid gap-4">
            <section className="bg-card rounded-xl border p-2 pt-4">
              <h2 className="px-2.5 pb-2 font-semibold">O que resolver primeiro</h2>
              {resolver.length === 0 && <p className="text-muted-foreground px-2.5 pb-3 text-sm">Nenhuma pendência nos pacientes com data.</p>}
              {resolver.map((p) => (
                <button key={p.vendaId} type="button" onClick={() => abrirFicha(p)} className="hover:bg-muted grid w-full gap-0.5 rounded-lg p-2.5 text-left text-sm">
                  <span className="flex justify-between gap-2">
                    <span className="truncate font-medium">{p.nome}</span>
                    <span className={cn("shrink-0 text-xs", CLASSE_TEXTO_TOM[TOM_SITUACAO[p.situacao]])}>{textoDias(p.dias!)}</span>
                  </span>
                  <span className="text-muted-foreground text-xs">{p.situacao === "passou" ? "A data passou: marque como realizada ou troque a data" : oQueFalta(p)}</span>
                </button>
              ))}
            </section>
            {semData.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setAba("pacientes");
                  setFiltro("sem_data");
                }}
                className="bg-card hover:border-primary/60 rounded-xl border p-4 text-left text-sm"
              >
                <span className="font-semibold">
                  {semData.length} {semData.length === 1 ? "paciente sem data" : "pacientes sem data"}
                </span>
                <span className="text-muted-foreground block text-xs">Vendas de transplante sem dia de cirurgia reservado. Ver a lista.</span>
              </button>
            )}
          </aside>
        </div>
      ) : (
        <div className="grid gap-3">
          <div role="group" aria-label="Filtro" className="flex flex-wrap gap-2">
            {FILTROS.map((f) => (
              <Button key={f.id} size="sm" variant={filtro === f.id ? "default" : "outline"} aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)}>
                {f.rotulo} ({pacientes.filter((p) => doFiltro(p, f.id)).length})
              </Button>
            ))}
          </div>
          {visiveis.length === 0 ? (
            <EstadoVazio icone={UsersIcon} titulo="Nenhum paciente aqui" descricao="Os pacientes vêm das vendas de transplante do Comercial." />
          ) : (
            <div className="bg-card overflow-x-auto rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Paciente</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Cirurgia</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead>O que falta</TableHead>
                    <TableHead className="text-right">Falta pagar</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visiveis.map((p) => (
                    <TableRow key={p.vendaId}>
                      <TableCell>
                        <button type="button" onClick={() => abrirFicha(p)} className="min-h-9 text-left font-medium underline underline-offset-4">
                          {p.nome}
                        </button>
                      </TableCell>
                      <TableCell>{p.tipo}</TableCell>
                      <TableCell className="whitespace-nowrap">{p.dia ? rotuloDia(p.dia) : "—"}</TableCell>
                      <TableCell>
                        <ChipSituacao tamanho="sm" tom={TOM_SITUACAO[p.situacao]}>
                          {ROTULO_SITUACAO[p.situacao]}
                        </ChipSituacao>
                      </TableCell>
                      <TableCell className="text-muted-foreground min-w-56 whitespace-normal">{oQueFalta(p)}</TableCell>
                      <TableCell className="text-right whitespace-nowrap tabular-nums">{p.valores ? formatarReais(p.valores.falta) : "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {naFicha && <FichaPaciente key={naFicha.vendaId} paciente={naFicha} datas={datas} hoje={hoje} podeGerenciar={podeGerenciar} fechar={fechar} />}
      {aberto?.tipo === "data" && <FormularioData data={aberto.data} fechar={fechar} />}
      {aberto?.tipo === "reserva" && (
        <ReservarVaga data={aberto.data} semData={semData} novaVenda={opcoesVenda ? () => setAberto({ tipo: "venda", dataId: aberto.data.id }) : null} fechar={fechar} />
      )}
      {aberto?.tipo === "venda" && opcoesVenda && (
        <Dialog open onOpenChange={(abrir) => !abrir && fechar()}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>Registrar nova venda</DialogTitle>
              <DialogDescription>A venda entra no Comercial e o paciente já aparece aqui.</DialogDescription>
            </DialogHeader>
            <FormularioVenda {...opcoesVenda} venda={null} dataCirurgiaInicial={aberto.dataId} somenteLeitura={false} fechar={fechar} />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/** Vaga livre clicada: põe nela um paciente que já comprou ou registra uma venda nova. */
function ReservarVaga({ data, semData, novaVenda, fechar }: { data: DataNaTela; semData: Paciente[]; novaVenda: (() => void) | null; fechar: () => void }) {
  const [pendente, iniciar] = useTransition();
  return (
    <Dialog open onOpenChange={(abrir) => !abrir && fechar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reservar {rotuloDia(data.dia)}</DialogTitle>
          <DialogDescription>{data.descricao}. Escolha quem já comprou e está sem data{novaVenda ? " ou registre uma venda nova" : ""}.</DialogDescription>
        </DialogHeader>
        {novaVenda && (
          <Button onClick={novaVenda}>
            <PlusIcon /> Registrar venda nova
          </Button>
        )}
        <div className="grid gap-1">
          {semData.length === 0 && <p className="text-muted-foreground text-sm">Nenhum paciente sem data.</p>}
          {semData.map((p) => (
            <button
              key={p.vendaId}
              type="button"
              disabled={pendente}
              onClick={() =>
                iniciar(async () => {
                  if (avisar(await definirDataAcao(p.vendaId, data.id))) fechar();
                })
              }
              className="hover:bg-muted grid min-h-11 rounded-lg border px-3 py-1.5 text-left disabled:opacity-60"
            >
              <span className="font-medium">{p.nome}</span>
              <span className="text-muted-foreground text-xs">
                {p.tipo} · venda de {p.dataVenda.split("-").reverse().join("/")}
              </span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
