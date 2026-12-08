import { ChevronRightIcon, FileTextIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ErroNegocio } from "@/lib/erros";
import { exigirUsuario } from "@/lib/sessao";
import { ID_MODELO } from "@/modulos/tarefas/componentes/modelo-url";
import { EditorPagina } from "@/modulos/tarefas/componentes/pagina/editor-pagina";
import { PainelTarefasPagina } from "@/modulos/tarefas/componentes/pagina/painel-tarefas-pagina";
import { PainelTarefa } from "@/modulos/tarefas/componentes/painel-tarefa";
import { esquemaFiltrosLista } from "@/modulos/tarefas/esquemas/tarefa";
import { navegaEmEspacos } from "@/modulos/tarefas/servicos/acesso";
import { obterPagina } from "@/modulos/tarefas/servicos/paginas";
import { obterListaComTarefas, obterTarefa } from "@/modulos/tarefas/servicos/tarefas";

export const metadata: Metadata = { title: "Página — IPEMaster OS" };

/** Converte "não encontrado" do serviço em 404; outros erros seguem. */
async function ou404<T>(promessa: Promise<T>): Promise<T> {
  try {
    return await promessa;
  } catch (erro) {
    if (erro instanceof ErroNegocio) notFound();
    throw erro;
  }
}

export default async function PaginaDeTarefas({ params, searchParams }: PageProps<"/tarefas/paginas/[paginaId]">) {
  const usuario = await exigirUsuario();
  if (!navegaEmEspacos(usuario)) redirect("/tarefas/minhas");

  const { paginaId } = await params;
  const busca = await searchParams;
  const dados = await ou404(obterPagina(usuario, paginaId));
  const { pagina } = dados;

  const lista = pagina.listaId ? await obterListaComTarefas(usuario, pagina.listaId, esquemaFiltrosLista.parse({})).catch(() => null) : null;
  const idTarefa = typeof busca.tarefa === "string" ? busca.tarefa : undefined;
  const detalhe = idTarefa ? await obterTarefa(usuario, idTarefa).catch(() => null) : null;
  const urlBase = `/tarefas/paginas/${paginaId}`;
  const modeloUrlTarefa = `${urlBase}?tarefa=${ID_MODELO}`;

  return (
    <div className="grid min-w-0 gap-4">
      <nav aria-label="Caminho" className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-1 text-sm">
        <span className="truncate">{dados.espaco.nome}</span>
        {dados.caminho.map((p) => (
          <span key={p.id} className="flex min-w-0 items-center gap-1">
            <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden />
            <Link href={`/tarefas/paginas/${p.id}`} className="hover:text-foreground truncate">
              {p.titulo}
            </Link>
          </span>
        ))}
      </nav>

      <div className="flex min-w-0 flex-col gap-6 lg:flex-row lg:items-start">
        <div className="grid min-w-0 flex-1 content-start gap-6">
          <EditorPagina
            key={pagina.id}
            pagina={{ id: pagina.id, titulo: pagina.titulo, conteudo: pagina.conteudo, versao: pagina.versao }}
            podeEditar={dados.podeEditar}
          />
          {dados.subpaginas.length > 0 && (
            <section aria-label="Subpáginas" className="grid gap-1 border-t pt-4">
              <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">Subpáginas</p>
              {dados.subpaginas.map((s) => (
                <Link key={s.id} href={`/tarefas/paginas/${s.id}`} className="hover:bg-muted flex items-center gap-2 rounded-md px-2 py-1.5 text-sm">
                  <FileTextIcon className="text-muted-foreground size-4" aria-hidden />
                  {s.titulo}
                </Link>
              ))}
            </section>
          )}
        </div>

        <PainelTarefasPagina
          paginaId={pagina.id}
          listas={dados.listas}
          listaId={lista ? pagina.listaId : null}
          status={lista?.status ?? []}
          tarefas={(lista?.principais ?? []).map((t) => ({
            id: t.id,
            titulo: t.titulo,
            statusId: t.statusId,
            dataEntrega: t.dataEntrega?.toISOString() ?? null,
          }))}
          podeEditar={dados.podeEditar}
          modeloUrlTarefa={modeloUrlTarefa}
        />
      </div>

      {detalhe && detalhe.tarefa.listaId === pagina.listaId && (
        <PainelTarefa
          key={detalhe.tarefa.id + detalhe.tarefa.atualizadoEm.toISOString()}
          dados={detalhe}
          urlFechar={urlBase}
          modeloUrlTarefa={modeloUrlTarefa}
        />
      )}
    </div>
  );
}
