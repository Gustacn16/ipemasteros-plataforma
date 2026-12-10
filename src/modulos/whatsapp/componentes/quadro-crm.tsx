"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ChipSituacao } from "@/componentes/chip-situacao";
import { cn } from "@/lib/utils";
import {
  formatarWhatsapp,
  normalizarWhatsapp,
} from "@/modulos/core/regras/perfil";
import { avisar } from "@/modulos/tarefas/componentes/avisar";
import { moverEtapaCrmAcao } from "../acoes/oficial-crm";
import type { CartaoCrm, TagCartao } from "../oficial/crm";
import {
  ETAPAS_CRM,
  ROTULO_ETAPA_CRM,
  iniciais,
  resumirTexto,
  tempoRelativo,
} from "../regras/crm-tela";
import { PainelContatoCrm, type UsuarioCrm } from "./painel-contato-crm";

type Etapa = (typeof ETAPAS_CRM)[number];
type Colunas = Record<Etapa, CartaoCrm[]>;
type Totais = Record<Etapa, number>;
const TIPO_ARRASTE = "application/x-crm-contato";

const COR_ETAPA: Record<Etapa, string> = {
  nova: "#3b82f6",
  em_atendimento: "#f59e0b",
  resolvida: "#22c55e",
  sem_interesse: "#64748b",
  saiu: "#ef4444",
};

/** Move o cartão de coluna no quadro local (antes do servidor responder). */
function mover(colunas: Colunas, totais: Totais, id: string, para: Etapa) {
  const item = ETAPAS_CRM.flatMap((e) => colunas[e]).find(
    (c) => c.contatoId === id,
  );
  if (!item || item.etapa === para) return { colunas, totais };
  const de = item.etapa;
  return {
    colunas: {
      ...colunas,
      [de]: colunas[de].filter((c) => c.contatoId !== id),
      [para]: [{ ...item, etapa: para }, ...colunas[para]],
    } as Colunas,
    totais: {
      ...totais,
      [de]: totais[de] - 1,
      [para]: totais[para] + 1,
    } as Totais,
  };
}

/**
 * Quadro do CRM: arrastar um cartão para outra coluna muda a etapa.
 * O seletor "Mover para…" no cartão serve para celular e teclado.
 */
export function QuadroCrm({
  colunas: colunasDoServidor,
  totais: totaisDoServidor,
  usuarios,
  tags,
  agora,
  hrefVerMais,
  filtrado,
  podeVerMais,
}: {
  colunas: Colunas;
  totais: Totais;
  usuarios: UsuarioCrm[];
  tags: TagCartao[];
  agora: Date;
  hrefVerMais: string;
  /** Há algum filtro escolhido. */
  filtrado: boolean;
  /** Ainda dá para pedir mais cartões (limite abaixo do máximo). */
  podeVerMais: boolean;
}) {
  const router = useRouter();
  const [estado, setEstado] = useState({
    colunas: colunasDoServidor,
    totais: totaisDoServidor,
  });
  const [base, setBase] = useState(colunasDoServidor);
  const [sobre, setSobre] = useState<Etapa | null>(null);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const [, iniciar] = useTransition();
  // Dados novos do servidor substituem o quadro local.
  if (colunasDoServidor !== base) {
    setBase(colunasDoServidor);
    setEstado({ colunas: colunasDoServidor, totais: totaisDoServidor });
  }
  const { colunas, totais } = estado;

  function soltar(id: string, para: Etapa) {
    const antes = estado;
    const item = ETAPAS_CRM.flatMap((e) => colunas[e]).find(
      (c) => c.contatoId === id,
    );
    if (!item || item.etapa === para) return; // mesma coluna: não chama o servidor
    if (
      para === "saiu" &&
      !window.confirm(
        `Mover ${item.nome} para "Saiu" também remove a pessoa dos próximos disparos. Continuar?`,
      )
    )
      return;
    setEstado(mover(colunas, totais, id, para));
    setAnuncio(
      `${item.nome} movido para ${ROTULO_ETAPA_CRM[para]}.${para === "saiu" ? " Não recebe mais disparos." : ""}`,
    );
    iniciar(async () => {
      const r = await moverEtapaCrmAcao(id, para);
      if (!avisar(r)) {
        setEstado(antes);
        setAnuncio("");
      }
      router.refresh();
    });
  }

  const vazioGeral = ETAPAS_CRM.every((e) => totais[e] === 0);
  if (vazioGeral && !filtrado) {
    return (
      <p className="text-muted-foreground rounded-xl border border-dashed px-6 py-10 text-center text-sm">
        Ainda ninguém respondeu aos disparos.
      </p>
    );
  }

  return (
    <>
      <p className="sr-only" role="status" aria-live="polite">
        {anuncio}
      </p>
      {vazioGeral && (
        <p className="text-muted-foreground rounded-xl border border-dashed px-6 py-6 text-center text-sm">
          Nenhum cartão com esses filtros.
        </p>
      )}
      {/* No celular as colunas empilham; da tela média em diante o quadro rola dentro do próprio espaço. */}
      <div className="relative min-w-0 md:overflow-x-auto md:pb-2">
        <div className="flex flex-col gap-3 md:flex-row">
          {ETAPAS_CRM.map((etapa) => (
            <section
              key={etapa}
              aria-labelledby={`crm-col-${etapa}`}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes(TIPO_ARRASTE)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setSobre(etapa);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                  setSobre((s) => (s === etapa ? null : s));
              }}
              onDrop={(e) => {
                e.preventDefault();
                setSobre(null);
                const id = e.dataTransfer.getData(TIPO_ARRASTE);
                if (id) soltar(id, etapa);
              }}
              className={cn(
                "bg-muted/40 grid min-w-0 content-start gap-2 rounded-xl border p-2 transition-colors md:min-h-40 md:w-72 md:shrink-0",
                sobre === etapa && "border-primary bg-primary/5",
              )}
            >
              <h2
                id={`crm-col-${etapa}`}
                className="flex items-center gap-2 px-1 py-0.5 text-sm font-semibold"
              >
                <ChipSituacao cor={COR_ETAPA[etapa]} tamanho="sm">
                  {ROTULO_ETAPA_CRM[etapa]}
                </ChipSituacao>
                <span className="text-muted-foreground font-normal tabular-nums">
                  {totais[etapa]}
                </span>
              </h2>
              {colunas[etapa].map((c) => (
                <div
                  key={c.contatoId}
                  className={cn(
                    "bg-card grid min-w-0 gap-1.5 rounded-lg border p-2.5 text-sm shadow-xs",
                    arrastando === c.contatoId && "opacity-50",
                  )}
                >
                  <div
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(TIPO_ARRASTE, c.contatoId);
                      e.dataTransfer.effectAllowed = "move";
                      setArrastando(c.contatoId);
                    }}
                    onDragEnd={() => {
                      setArrastando(null);
                      setSobre(null);
                    }}
                    className="grid min-w-0 cursor-grab gap-1.5 active:cursor-grabbing"
                  >
                    <button
                      type="button"
                      onClick={() => setAberto(c.contatoId)}
                      className="focus-visible:ring-ring grid min-w-0 gap-1 rounded text-left focus-visible:ring-2 focus-visible:outline-none"
                    >
                      <span className="flex items-start justify-between gap-2">
                        <span className="min-w-0">
                          <span className="block truncate font-medium">
                            {c.nome}
                          </span>
                          <span className="text-muted-foreground block text-xs">
                            {formatarWhatsapp(normalizarWhatsapp(c.telefone))}
                          </span>
                        </span>
                        {c.responsavel && (
                          <span
                            title={c.responsavel.nome}
                            aria-label={`Responsável: ${c.responsavel.nome}`}
                            className="bg-primary text-primary-foreground flex size-6 shrink-0 items-center justify-center rounded-full text-[0.65rem] font-semibold"
                          >
                            {iniciais(c.responsavel.nome)}
                          </span>
                        )}
                      </span>
                      {c.ultimaResposta && (
                        <span className="break-words">
                          {resumirTexto(c.ultimaResposta.texto)}
                        </span>
                      )}
                      <span className="text-muted-foreground flex flex-wrap gap-x-2 text-xs">
                        {c.campanha && (
                          <span className="truncate">{c.campanha.nome}</span>
                        )}
                        <span>{tempoRelativo(c.ultimaRespostaEm, agora)}</span>
                      </span>
                    </button>
                    {c.tags.length > 0 && (
                      <span className="flex flex-wrap gap-1">
                        {c.tags.map((t) => (
                          <ChipSituacao key={t.id} cor={t.cor} tamanho="sm">
                            {t.nome}
                          </ChipSituacao>
                        ))}
                      </span>
                    )}
                  </div>
                  <select
                    aria-label={`Mover ${c.nome} para…`}
                    value=""
                    onChange={(e) => {
                      if (e.target.value)
                        soltar(c.contatoId, e.target.value as Etapa);
                    }}
                    className="border-input bg-background focus-visible:ring-ring h-7 w-full min-w-0 rounded-md border px-1 text-xs focus-visible:ring-2 focus-visible:outline-none"
                  >
                    <option value="">Mover para…</option>
                    {ETAPAS_CRM.filter((e) => e !== c.etapa).map((e) => (
                      <option key={e} value={e}>
                        {ROTULO_ETAPA_CRM[e]}
                        {e === "saiu" ? " (sai dos disparos)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
              {colunas[etapa].length === 0 && (
                <p className="text-muted-foreground px-1 py-2 text-xs">
                  {arrastando ? "Solte aqui" : "Ninguém aqui."}
                </p>
              )}
              {podeVerMais && totais[etapa] > colunas[etapa].length && (
                <Link
                  href={hrefVerMais}
                  scroll={false}
                  className="text-primary px-1 py-1 text-xs font-medium hover:underline"
                >
                  Ver mais ({totais[etapa] - colunas[etapa].length})
                </Link>
              )}
            </section>
          ))}
        </div>
      </div>
      <PainelContatoCrm
        contatoId={aberto}
        usuarios={usuarios}
        tagsExistentes={tags}
        agora={agora}
        aoFechar={() => setAberto(null)}
      />
    </>
  );
}
