"use client";

import { ChevronRightIcon, ListTodoIcon, PanelRightCloseIcon, PanelRightOpenIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import { Button } from "@/componentes/ui/button";
import { cn } from "@/lib/utils";
import { definirListaPainelAcao } from "../../acoes/paginas";
import { mudarStatusAcao } from "../../acoes/tarefas";
import { ERRO_SUBTAREFAS_ABERTAS } from "../../regras/status";
import { avisar } from "../avisar";
import { PontoCor } from "../exibicao";
import { ID_MODELO } from "../modelo-url";
import { NovaTarefaRapida } from "../nova-tarefa-rapida";

type Status = { id: string; nome: string; cor: string; tipo: string };
type Tarefa = { id: string; titulo: string; statusId: string; dataEntrega: string | null };

type Props = {
  paginaId: string;
  listas: { id: string; nome: string }[];
  listaId: string | null;
  status: Status[];
  tarefas: Tarefa[];
  podeEditar: boolean;
  modeloUrlTarefa: string;
};

const ler = (chave: string) => {
  try {
    return window.localStorage.getItem(chave);
  } catch {
    return null;
  }
};
const EVENTO_PREFERENCIA = "pagina-preferencia";
const gravar = (chave: string, valor: string) => {
  try {
    window.localStorage.setItem(chave, valor);
  } catch {
    // Navegador sem armazenamento: só não lembra a escolha.
  }
  window.dispatchEvent(new Event(EVENTO_PREFERENCIA));
};
const assinar = (aviso: () => void) => {
  window.addEventListener("storage", aviso);
  window.addEventListener(EVENTO_PREFERENCIA, aviso);
  return () => {
    window.removeEventListener("storage", aviso);
    window.removeEventListener(EVENTO_PREFERENCIA, aviso);
  };
};
/** Preferência guardada no navegador (null no servidor e sem armazenamento). */
const usePreferencia = (chave: string) =>
  useSyncExternalStore(
    assinar,
    () => ler(chave),
    () => null,
  );

/** Painel "Tarefas" ao lado da página: tarefas reais de uma lista do espaço, por status. */
export function PainelTarefasPagina({ paginaId, listas, listaId, status, tarefas, podeEditar, modeloUrlTarefa }: Props) {
  const router = useRouter();
  const chaveAberto = `pagina-painel-${paginaId}`;
  const aberto = usePreferencia(chaveAberto) !== "0";
  const esconderConcluidas = usePreferencia("pagina-esconder-concluidas") === "1";
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const [pendente, iniciar] = useTransition();

  const alternarPainel = (valor: boolean) => gravar(chaveAberto, valor ? "1" : "0");

  if (!aberto) {
    return (
      <Button variant="outline" size="sm" className="self-start lg:sticky lg:top-4" onClick={() => alternarPainel(true)}>
        <PanelRightOpenIcon /> Tarefas
      </Button>
    );
  }

  const primeiroAberto = status.find((s) => s.tipo !== "concluido");
  const primeiroConcluido = status.find((s) => s.tipo === "concluido");
  const concluidos = new Set(status.filter((s) => s.tipo === "concluido").map((s) => s.id));

  function marcar(t: Tarefa, concluir: boolean) {
    const destino = concluir ? primeiroConcluido : primeiroAberto;
    if (!destino) return;
    iniciar(async () => {
      let r = await mudarStatusAcao({ tarefaId: t.id, statusId: destino.id });
      if (!r.ok && r.mensagem === ERRO_SUBTAREFAS_ABERTAS) {
        if (!window.confirm(ERRO_SUBTAREFAS_ABERTAS)) return;
        r = await mudarStatusAcao({ tarefaId: t.id, statusId: destino.id, confirmarSubtarefasAbertas: true });
      }
      if (avisar(r)) router.refresh();
    });
  }

  return (
    <aside aria-label="Tarefas da página" className="bg-card grid content-start gap-3 rounded-2xl border p-3 lg:sticky lg:top-4 lg:w-80 lg:shrink-0">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <ListTodoIcon className="size-4" aria-hidden /> Tarefas
        </p>
        <button
          type="button"
          onClick={() => alternarPainel(false)}
          className="text-muted-foreground hover:bg-muted hover:text-foreground rounded p-1"
          aria-label="Fechar painel de tarefas"
        >
          <PanelRightCloseIcon className="size-4" />
        </button>
      </div>

      <select
        aria-label="Lista mostrada no painel"
        value={listaId ?? ""}
        disabled={!podeEditar || pendente}
        onChange={(e) =>
          iniciar(async () => {
            if (avisar(await definirListaPainelAcao(paginaId, e.target.value || null))) router.refresh();
          })
        }
        className="border-input bg-background h-9 rounded-md border px-2 text-sm"
      >
        <option value="">Escolha uma lista…</option>
        {listas.map((l) => (
          <option key={l.id} value={l.id}>
            {l.nome}
          </option>
        ))}
      </select>

      {!listaId ? (
        <p className="text-muted-foreground text-sm">
          {listas.length ? "Escolha uma lista deste espaço para ver as tarefas aqui." : "Crie uma lista neste espaço para ver tarefas aqui."}
        </p>
      ) : (
        <>
          {podeEditar && <NovaTarefaRapida listaId={listaId} />}
          <label className="text-muted-foreground flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              className="accent-primary"
              checked={esconderConcluidas}
              onChange={(e) => gravar("pagina-esconder-concluidas", e.target.checked ? "1" : "0")}
            />
            Esconder concluídas
          </label>
          <div className="grid gap-1">
            {status
              .filter((s) => !(esconderConcluidas && s.tipo === "concluido"))
              .map((s) => {
                const daColuna = tarefas.filter((t) => t.statusId === s.id);
                const fechado = fechados.has(s.id);
                return (
                  <section key={s.id} className="grid gap-1">
                    <button
                      type="button"
                      aria-expanded={!fechado}
                      onClick={() =>
                        setFechados((f) => {
                          const n = new Set(f);
                          if (n.has(s.id)) n.delete(s.id);
                          else n.add(s.id);
                          return n;
                        })
                      }
                      className="hover:bg-muted flex items-center gap-2 rounded-md px-1.5 py-1 text-xs font-semibold tracking-wide uppercase"
                    >
                      <ChevronRightIcon className={cn("size-3.5 transition-transform", !fechado && "rotate-90")} aria-hidden />
                      <PontoCor cor={s.cor} className="size-2" />
                      <span className="min-w-0 flex-1 truncate text-left">{s.nome}</span>
                      <span className="text-muted-foreground tabular-nums">{daColuna.length}</span>
                    </button>
                    {!fechado &&
                      daColuna.map((t) => {
                        const feita = concluidos.has(t.statusId);
                        return (
                          <div key={t.id} className="bg-background flex items-start gap-2 rounded-lg border px-2.5 py-2">
                            <input
                              type="checkbox"
                              className="accent-primary mt-1"
                              checked={feita}
                              disabled={!podeEditar || pendente}
                              onChange={(e) => marcar(t, e.target.checked)}
                              aria-label={feita ? `Reabrir ${t.titulo}` : `Concluir ${t.titulo}`}
                            />
                            <Link
                              href={modeloUrlTarefa.replace(ID_MODELO, t.id)}
                              scroll={false}
                              className={cn("min-w-0 flex-1 text-sm hover:underline", feita && "text-muted-foreground line-through")}
                            >
                              {t.titulo}
                              {t.dataEntrega && (
                                <span className="text-muted-foreground block text-xs no-underline">
                                  {new Date(t.dataEntrega).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" })}
                                </span>
                              )}
                            </Link>
                          </div>
                        );
                      })}
                  </section>
                );
              })}
          </div>
        </>
      )}
    </aside>
  );
}
