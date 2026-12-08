"use client";

import { MessageSquareIcon, MoreHorizontalIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Button } from "@/componentes/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/componentes/ui/dropdown-menu";
import { formatarDataHora } from "@/lib/datas";
import { cn } from "@/lib/utils";
import { comentarAcao, editarComentarioAcao, excluirComentarioAcao, marcarMencoesTarefaLidasAcao } from "../acoes/comentarios";
import { TAMANHO_MAXIMO_COMENTARIO, consultaMencao, partesComentario } from "../regras/comentario";
import { avisar } from "./avisar";
import { CLASSE_TITULO_SECAO } from "./exibicao";

type Pessoa = { id: string; nome: string };
type Comentario = {
  id: string;
  texto: string;
  criadoEm: Date;
  editadoEm: Date | null;
  autor: { id: string; nome: string };
  mencoes: { usuario: Pessoa }[];
};

const semAcento = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Texto do comentário com links, tempos (01:23) e @menções em destaque. Nunca usa HTML. */
export function TextoComentario({ texto, mencionados }: { texto: string; mencionados: string[] }) {
  return (
    <p className="text-sm break-words whitespace-pre-wrap">
      {partesComentario(texto, mencionados).map((p, i) => {
        if (p.tipo === "link")
          return (
            <a key={i} href={p.valor} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2">
              {p.valor}
            </a>
          );
        if (p.tipo === "tempo")
          return (
            <span key={i} className="bg-primary/10 text-primary rounded px-1 font-mono text-[0.8rem] tabular-nums">
              {p.valor}
            </span>
          );
        if (p.tipo === "mencao")
          return (
            <span key={i} className="text-primary font-medium">
              {p.valor}
            </span>
          );
        return <span key={i}>{p.valor}</span>;
      })}
    </p>
  );
}

/** Caixa de texto com @ para marcar pessoas; Ctrl/⌘+Enter envia. */
function CaixaComentario({
  pessoas,
  inicial,
  mencionadosIniciais,
  rotulo,
  enviar,
  cancelar,
}: {
  pessoas: Pessoa[];
  inicial?: string;
  mencionadosIniciais?: string[];
  rotulo: string;
  enviar: (texto: string, mencionados: string[]) => Promise<boolean>;
  cancelar?: () => void;
}) {
  const idLista = useId();
  const campo = useRef<HTMLTextAreaElement>(null);
  const [texto, setTexto] = useState(inicial ?? "");
  const [mencionados, setMencionados] = useState<string[]>(mencionadosIniciais ?? []);
  const [consulta, setConsulta] = useState<{ inicio: number; termo: string } | null>(null);
  const [destaque, setDestaque] = useState(0);
  const [pendente, iniciar] = useTransition();

  // Depois de um nome já escolhido ("@Ana " + palavra seguinte), a lista não reabre.
  const nomeCompleto = consulta && pessoas.some((p) => semAcento(consulta.termo).startsWith(`${semAcento(p.nome)} `));
  const sugestoes =
    consulta && !nomeCompleto ? pessoas.filter((p) => semAcento(p.nome).includes(semAcento(consulta.termo))).slice(0, 6) : [];
  const abertas = sugestoes.length > 0;

  function atualizarConsulta(valor: string, cursor: number) {
    setConsulta(consultaMencao(valor, cursor));
    setDestaque(0);
  }

  function escolher(p: Pessoa) {
    if (!consulta) return;
    // Troca exatamente o "@termo" digitado, sem depender de onde o cursor está agora.
    const fim = consulta.inicio + 1 + consulta.termo.length;
    const novo = `${texto.slice(0, consulta.inicio)}@${p.nome} ${texto.slice(fim)}`;
    const posicao = consulta.inicio + p.nome.length + 2;
    setTexto(novo);
    setMencionados((m) => (m.includes(p.id) ? m : [...m, p.id]));
    setConsulta(null);
    requestAnimationFrame(() => {
      campo.current?.focus();
      campo.current?.setSelectionRange(posicao, posicao);
    });
  }

  function mandar() {
    const limpo = texto.trim();
    if (!limpo || pendente) return;
    iniciar(async () => {
      // O servidor confere de novo; aqui só manda quem ainda aparece no texto.
      const ativos = mencionados.filter((id) => {
        const p = pessoas.find((x) => x.id === id);
        return p && limpo.includes(`@${p.nome}`);
      });
      if (await enviar(limpo, ativos)) {
        setTexto("");
        setMencionados([]);
      }
    });
  }

  return (
    <div className="grid gap-2">
      <div className="relative">
        <textarea
          ref={campo}
          value={texto}
          rows={3}
          maxLength={TAMANHO_MAXIMO_COMENTARIO}
          placeholder="Escreva uma atualização ou correção. Use @ para marcar alguém."
          aria-label={rotulo}
          role="combobox"
          aria-expanded={abertas}
          aria-controls={idLista}
          aria-autocomplete="list"
          className="border-input bg-background focus-visible:ring-ring/50 w-full resize-y rounded-md border px-3 py-2 text-sm outline-none focus-visible:ring-[3px]"
          onChange={(e) => {
            setTexto(e.target.value);
            atualizarConsulta(e.target.value, e.target.selectionStart);
          }}
          onClick={(e) => atualizarConsulta(texto, e.currentTarget.selectionStart)}
          onBlur={() => setTimeout(() => setConsulta(null), 150)}
          onKeyDown={(e) => {
            if (abertas) {
              if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
                setConsulta(null);
                return;
              }
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const passo = e.key === "ArrowDown" ? 1 : -1;
                setDestaque((d) => (d + passo + sugestoes.length) % sugestoes.length);
                return;
              }
              if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                escolher(sugestoes[destaque]);
                return;
              }
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setConsulta(null);
                return;
              }
            }
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              mandar();
            }
            // Esc dentro da caixa não fecha o painel inteiro.
            if (e.key === "Escape") e.stopPropagation();
          }}
        />
        {abertas && (
          <ul
            id={idLista}
            role="listbox"
            className="bg-popover text-popover-foreground absolute top-full left-0 z-20 mt-1 w-64 rounded-md border p-1 shadow-md"
          >
            {sugestoes.map((p, i) => (
              <li
                key={p.id}
                role="option"
                aria-selected={i === destaque}
                onMouseDown={(e) => {
                  e.preventDefault();
                  escolher(p);
                }}
                className={cn("cursor-pointer rounded px-2 py-1.5 text-sm", i === destaque && "bg-accent text-accent-foreground")}
              >
                {p.nome}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex items-center justify-end gap-2">
        <span className="text-muted-foreground mr-auto hidden text-xs sm:inline">Ctrl+Enter envia</span>
        {cancelar && (
          <Button type="button" variant="ghost" size="sm" onClick={cancelar} disabled={pendente}>
            Cancelar
          </Button>
        )}
        <Button type="button" size="sm" onClick={mandar} disabled={pendente || !texto.trim()}>
          {pendente ? "Enviando…" : rotulo}
        </Button>
      </div>
    </div>
  );
}

function ItemComentario({
  comentario,
  pessoas,
  podeEditar,
  podeApagar,
}: {
  comentario: Comentario;
  pessoas: Pessoa[];
  podeEditar: boolean;
  podeApagar: boolean;
}) {
  const router = useRouter();
  const [editando, setEditando] = useState(false);
  const [, iniciar] = useTransition();
  const nomes = comentario.mencoes.map((m) => m.usuario.nome);

  const apagar = () => {
    if (!window.confirm("Apagar este comentário?")) return;
    iniciar(async () => {
      if (avisar(await excluirComentarioAcao(comentario.id))) router.refresh();
    });
  };

  return (
    <li className="group/comentario grid gap-1">
      <div className="flex items-center gap-2 text-sm">
        <span className="font-medium">{comentario.autor.nome}</span>
        <span className="text-muted-foreground text-xs">
          {formatarDataHora(comentario.criadoEm)}
          {comentario.editadoEm && " · editado"}
        </span>
        {(podeEditar || podeApagar) && !editando && (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="Opções do comentário"
              className="text-muted-foreground hover:bg-muted ml-auto rounded p-1 opacity-100 sm:opacity-0 sm:group-hover/comentario:opacity-100 sm:focus-visible:opacity-100"
            >
              <MoreHorizontalIcon className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {podeEditar && (
                <DropdownMenuItem onSelect={() => setEditando(true)}>
                  <PencilIcon className="size-4" /> Editar
                </DropdownMenuItem>
              )}
              {podeApagar && (
                <DropdownMenuItem onSelect={apagar} className="text-destructive">
                  <Trash2Icon className="size-4" /> Apagar
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {editando ? (
        <CaixaComentario
          pessoas={pessoas}
          inicial={comentario.texto}
          mencionadosIniciais={comentario.mencoes.map((m) => m.usuario.id)}
          rotulo="Salvar"
          cancelar={() => setEditando(false)}
          enviar={async (texto, mencionados) => {
            const ok = avisar(await editarComentarioAcao({ comentarioId: comentario.id, texto, mencionados }));
            if (ok) {
              setEditando(false);
              router.refresh();
            }
            return ok;
          }}
        />
      ) : (
        <TextoComentario texto={comentario.texto} mencionados={nomes} />
      )}
    </li>
  );
}

/** Seção "Comentários" do painel da tarefa: atualizações e correções, com @menção. */
export function ComentariosTarefa({
  tarefaId,
  comentarios,
  mencionaveis,
  usuarioId,
  podeApagarQualquer,
}: {
  tarefaId: string;
  comentarios: Comentario[];
  mencionaveis: Pessoa[];
  usuarioId: string;
  podeApagarQualquer: boolean;
}) {
  const router = useRouter();
  // Abrir a tarefa marcou menções como lidas: atualiza o número do menu.
  useEffect(() => {
    void marcarMencoesTarefaLidasAcao(tarefaId).then((r) => {
      if (r.ok && r.dados && r.dados.marcadas > 0) router.refresh();
    });
  }, [tarefaId, router]);
  return (
    <section className="grid gap-3" aria-labelledby="titulo-comentarios">
      <h3 id="titulo-comentarios" className={cn("flex items-center gap-1.5", CLASSE_TITULO_SECAO)}>
        <MessageSquareIcon className="size-3.5" aria-hidden /> Comentários
        {comentarios.length > 0 && <span className="text-muted-foreground font-normal tabular-nums">{comentarios.length}</span>}
      </h3>
      {comentarios.length > 0 && (
        <ol className="grid gap-4">
          {comentarios.map((c) => (
            <ItemComentario
              key={c.id}
              comentario={c}
              pessoas={mencionaveis}
              podeEditar={c.autor.id === usuarioId}
              podeApagar={c.autor.id === usuarioId || podeApagarQualquer}
            />
          ))}
        </ol>
      )}
      <CaixaComentario
        pessoas={mencionaveis}
        rotulo="Comentar"
        enviar={async (texto, mencionados) => {
          const ok = avisar(await comentarAcao({ tarefaId, texto, mencionados }));
          if (ok) router.refresh();
          return ok;
        }}
      />
    </section>
  );
}
