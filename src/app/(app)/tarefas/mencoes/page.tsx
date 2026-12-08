import type { Metadata } from "next";
import Link from "next/link";
import { AtSignIcon } from "lucide-react";
import { CabecalhoPagina } from "@/componentes/cabecalho-pagina";
import { EstadoVazio } from "@/componentes/estado-vazio";
import { formatarDataHora } from "@/lib/datas";
import { exigirPermissaoPagina } from "@/lib/sessao";
import { MarcarMencoesLidas } from "@/modulos/tarefas/componentes/marcar-mencoes-lidas";
import { PontoCor } from "@/modulos/tarefas/componentes/exibicao";
import { navegaEmEspacos } from "@/modulos/tarefas/servicos/acesso";
import { listarMencoes } from "@/modulos/tarefas/servicos/comentarios";

export const metadata: Metadata = { title: "Menções — IPEMaster OS" };

const TAMANHO_TRECHO = 180;

export default async function PaginaMencoes() {
  const usuario = await exigirPermissaoPagina("tarefas:usar");
  const mencoes = await listarMencoes(usuario);
  const naoLidas = mencoes.filter((m) => !m.lidaEm).length;
  const abreLista = navegaEmEspacos(usuario);

  return (
    <div className="grid max-w-4xl grid-cols-1 gap-6">
      <CabecalhoPagina
        titulo="Menções"
        descricao={naoLidas === 0 ? "Comentários em que marcaram você." : `${naoLidas} ${naoLidas === 1 ? "menção nova" : "menções novas"}.`}
        acoes={naoLidas > 0 ? <MarcarMencoesLidas /> : undefined}
      />

      {mencoes.length === 0 ? (
        <EstadoVazio icone={AtSignIcon} titulo="Ninguém marcou você ainda" descricao="Quando alguém escrever @seu nome num comentário, aparece aqui." />
      ) : (
        <ul className="bg-card divide-y rounded-xl border">
          {mencoes.map(({ lidaEm, comentario: c }) => {
            const trecho = c.texto.length > TAMANHO_TRECHO ? `${c.texto.slice(0, TAMANHO_TRECHO)}…` : c.texto;
            const conteudo = (
              <>
                <span aria-hidden className={lidaEm ? "mt-2 size-2 shrink-0" : "bg-primary mt-2 size-2 shrink-0 rounded-full"} />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="text-sm">
                    <span className="font-medium">{c.autor.nome}</span> marcou você em <span className="font-medium">{c.tarefa.titulo}</span>
                    {!lidaEm && <span className="sr-only"> (nova)</span>}
                  </span>
                  <span className="text-muted-foreground line-clamp-2 text-sm whitespace-pre-wrap">{trecho}</span>
                  <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
                    <PontoCor cor={c.tarefa.lista.espaco.cor} className="size-2" />
                    {c.tarefa.lista.espaco.nome} › {c.tarefa.lista.nome} · {formatarDataHora(c.criadoEm)}
                  </span>
                </span>
              </>
            );
            return (
              <li key={c.id}>
                {abreLista ? (
                  <Link href={`/tarefas/listas/${c.tarefa.lista.id}?tarefa=${c.tarefa.id}`} className="hover:bg-muted/50 flex gap-3 px-3 py-3">
                    {conteudo}
                  </Link>
                ) : (
                  <div className="flex gap-3 px-3 py-3">{conteudo}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
