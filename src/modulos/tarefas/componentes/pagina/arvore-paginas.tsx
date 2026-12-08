"use client";

import { ChevronRightIcon, FileTextIcon, FolderInputIcon, MoreHorizontalIcon, PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Button } from "@/componentes/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/componentes/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/componentes/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { criarPaginaAcao, excluirPaginaAcao, moverPaginaAcao } from "../../acoes/paginas";
import { descendentes, montarArvore, type PaginaArvore } from "../../regras/pagina";
import { avisar } from "../avisar";

export type PaginaMenu = { id: string; titulo: string; paiId: string | null };

const botaoIcone = "text-muted-foreground hover:bg-muted hover:text-foreground rounded p-1";
// A partir do 5º nível o recuo para de crescer (spec).
const NIVEL_MAXIMO_RECUO = 5;

/** Cria uma página (na raiz do espaço ou dentro de outra) e abre. */
export function useCriarPagina() {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const criar = (espacoId: string, paiId?: string) =>
    iniciar(async () => {
      const r = await criarPaginaAcao({ espacoId, paiId });
      if (avisar(r) && r.dados) router.push(`/tarefas/paginas/${r.dados.id}`);
    });
  return { criar, pendente };
}

function DialogoMover({ pagina, paginas, fechar }: { pagina: PaginaMenu; paginas: PaginaMenu[]; fechar: () => void }) {
  const [destino, setDestino] = useState(pagina.paiId ?? "");
  const [pendente, iniciar] = useTransition();
  // Não oferece a própria página nem o que está abaixo dela.
  const proibidas = new Set([pagina.id, ...descendentes(paginas, pagina.id)]);
  return (
    <Dialog open onOpenChange={(aberto) => !aberto && fechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mover {pagina.titulo}</DialogTitle>
          <DialogDescription>As subpáginas vão junto. A página fica no mesmo espaço.</DialogDescription>
        </DialogHeader>
        <select
          aria-label="Destino"
          value={destino}
          onChange={(e) => setDestino(e.target.value)}
          className="border-input bg-background h-9 rounded-md border px-2 text-sm"
        >
          <option value="">Raiz do espaço</option>
          {paginas
            .filter((p) => !proibidas.has(p.id))
            .map((p) => (
              <option key={p.id} value={p.id}>
                Dentro de {p.titulo}
              </option>
            ))}
        </select>
        <DialogFooter>
          <Button
            disabled={pendente}
            onClick={() =>
              iniciar(async () => {
                if (avisar(await moverPaginaAcao(pagina.id, destino || null))) fechar();
              })
            }
          >
            {pendente ? "Movendo…" : "Mover"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ItemPagina({
  no,
  nivel,
  espacoId,
  paginas,
  abertos,
  alternar,
  podeGerenciar,
}: {
  no: PaginaArvore<PaginaMenu>;
  nivel: number;
  espacoId: string;
  paginas: PaginaMenu[];
  abertos: Set<string>;
  alternar: (id: string) => void;
  podeGerenciar: boolean;
}) {
  const caminho = usePathname();
  const router = useRouter();
  const href = `/tarefas/paginas/${no.id}`;
  const ativo = caminho === href;
  const aberto = abertos.has(no.id);
  const { criar, pendente } = useCriarPagina();
  const [movendo, setMovendo] = useState(false);
  const [, iniciar] = useTransition();

  const excluir = () => {
    const extra = no.filhas.length ? " As subpáginas dela também serão excluídas." : "";
    if (!window.confirm(`Excluir a página ${no.titulo}?${extra}`)) return;
    iniciar(async () => {
      const removidas = [no.id, ...descendentes(paginas, no.id)].map((id) => `/tarefas/paginas/${id}`);
      if (avisar(await excluirPaginaAcao(no.id)) && removidas.includes(caminho)) router.push("/tarefas/minhas");
    });
  };

  return (
    <>
      <div className="group/pagina relative flex items-center" style={{ paddingLeft: `${0.9 + Math.min(nivel, NIVEL_MAXIMO_RECUO) * 0.75}rem` }}>
        <button
          type="button"
          onClick={() => alternar(no.id)}
          aria-label={aberto ? `Fechar ${no.titulo}` : `Abrir ${no.titulo}`}
          aria-expanded={aberto}
          className={cn(botaoIcone, "p-0.5", no.filhas.length === 0 && "invisible")}
        >
          <ChevronRightIcon className={cn("size-3.5 transition-transform", aberto && "rotate-90")} />
        </button>
        <Link
          href={href}
          aria-current={ativo ? "page" : undefined}
          className={cn(
            "hover:bg-muted flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 py-1.5 text-sm",
            ativo && "bg-accent text-accent-foreground hover:bg-accent font-medium",
          )}
        >
          <FileTextIcon className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
          <span className={cn("truncate", podeGerenciar && "pr-12")}>{no.titulo}</span>
        </Link>
        {podeGerenciar && (
          <div className="absolute top-1/2 right-1 flex -translate-y-1/2 items-center opacity-0 group-hover/pagina:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
            <button type="button" className={botaoIcone} disabled={pendente} onClick={() => criar(espacoId, no.id)} aria-label={`Nova subpágina em ${no.titulo}`}>
              <PlusIcon className="size-3.5" />
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className={botaoIcone} aria-label={`Opções de ${no.titulo}`}>
                  <MoreHorizontalIcon className="size-3.5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setMovendo(true)}>
                  <FolderInputIcon /> Mover para…
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onSelect={excluir}>
                  <Trash2Icon /> Excluir
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>
      {movendo && <DialogoMover pagina={no} paginas={paginas} fechar={() => setMovendo(false)} />}
      {aberto &&
        no.filhas.map((f) => (
          <ItemPagina
            key={f.id}
            no={f}
            nivel={nivel + 1}
            espacoId={espacoId}
            paginas={paginas}
            abertos={abertos}
            alternar={alternar}
            podeGerenciar={podeGerenciar}
          />
        ))}
    </>
  );
}

/** Páginas do espaço no menu de Tarefas, em árvore. Abre sozinho o caminho até a página atual. */
export function ArvorePaginas({ espacoId, paginas, podeGerenciar }: { espacoId: string; paginas: PaginaMenu[]; podeGerenciar: boolean }) {
  const caminho = usePathname();
  const arvore = useMemo(() => montarArvore(paginas), [paginas]);
  const [abertos, setAbertos] = useState<Set<string>>(() => {
    const atual = caminho.startsWith("/tarefas/paginas/") ? caminho.split("/")[3] : undefined;
    const porId = new Map(paginas.map((p) => [p.id, p]));
    const iniciais = new Set<string>();
    for (let p = atual ? porId.get(atual) : undefined; p?.paiId && !iniciais.has(p.paiId); p = porId.get(p.paiId)) iniciais.add(p.paiId);
    return iniciais;
  });
  const alternar = (id: string) =>
    setAbertos((a) => {
      const n = new Set(a);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return arvore.map((no) => (
    <ItemPagina key={no.id} no={no} nivel={0} espacoId={espacoId} paginas={paginas} abertos={abertos} alternar={alternar} podeGerenciar={podeGerenciar} />
  ));
}
