import Link from "next/link";
import { FileTextIcon } from "lucide-react";
import { cn } from "cn";
import { EstadoVazio } from "@/componentes/estado-vazio";
import { Button } from "@/componentes/ui/button";
import { Input } from "@/componentes/ui/input";
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@/componentes/ui/table";
import type { SituacaoModeloOficial } from "@/generated/prisma/client";
import { formatarDataHora } from "@/lib/datas";
import type { ModeloNaTela } from "../oficial/modelos";
import { LinhaModelo } from "./linha-modelo";
import { ROTULO_SITUACAO } from "./rotulos-modelo";

export type FiltroModelos = {
  busca: string;
  categoria: "" | "marketing" | "utilidade";
  situacao: "" | SituacaoModeloOficial;
};

const CONTADORES: [SituacaoModeloOficial, string][] = [
  ["aprovado", "Aprovados"],
  ["em_analise", "Em análise"],
  ["recusado", "Recusados"],
  ["rascunho", "Rascunhos"],
  ["pausado", "Pausados"],
  ["desativado", "Desativados"],
];

function endereco(f: FiltroModelos, mudanca: Partial<FiltroModelos>): string {
  const novo = { ...f, ...mudanca };
  const q = new URLSearchParams();
  if (novo.busca) q.set("busca", novo.busca);
  if (novo.categoria) q.set("categoria", novo.categoria);
  if (novo.situacao) q.set("situacao", novo.situacao);
  const texto = q.toString();
  return texto ? `/whatsapp/modelos?${texto}` : "/whatsapp/modelos";
}

const CLASSE_PILULA =
  "rounded-full border px-3 py-1 text-sm whitespace-nowrap transition-colors";

/** Tabela dos modelos, no estilo do Gerenciador da Meta, com contadores e filtros por endereço. */
export function ListaModelos({
  modelos,
  filtro,
}: {
  modelos: ModeloNaTela[];
  filtro: FiltroModelos;
}) {
  if (modelos.length === 0) {
    return (
      <EstadoVazio
        icone={FileTextIcon}
        titulo="Nenhum modelo"
        descricao='Use "Novo modelo" para criar o primeiro.'
      />
    );
  }
  const busca = filtro.busca.toLowerCase();
  const visiveis = modelos.filter(
    (m) =>
      (!busca || m.nome.toLowerCase().includes(busca)) &&
      (!filtro.categoria || m.categoria === filtro.categoria) &&
      (!filtro.situacao || m.situacao === filtro.situacao),
  );
  const filtrando = Boolean(
    filtro.busca || filtro.categoria || filtro.situacao,
  );
  return (
    <div className="grid gap-4">
      <div
        className="flex flex-wrap items-center gap-2"
        aria-label="Filtrar por situação"
      >
        {CONTADORES.map(([s, rotulo]) => {
          const total = modelos.filter((m) => m.situacao === s).length;
          const ativo = filtro.situacao === s;
          return (
            <Link
              key={s}
              href={endereco(filtro, { situacao: ativo ? "" : s })}
              aria-current={ativo ? "true" : undefined}
              className={cn(
                CLASSE_PILULA,
                ativo
                  ? "border-foreground bg-foreground text-background"
                  : "hover:bg-muted",
              )}
            >
              {rotulo} {total}
            </Link>
          );
        })}
        {filtrando && (
          <Link
            href="/whatsapp/modelos"
            className="text-sm underline-offset-4 hover:underline"
          >
            Limpar filtros
          </Link>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <form
          key={`${filtro.busca}|${filtro.categoria}|${filtro.situacao}`}
          action="/whatsapp/modelos"
          className="flex items-center gap-2">
          {filtro.categoria && (
            <input type="hidden" name="categoria" value={filtro.categoria} />
          )}
          {filtro.situacao && (
            <input type="hidden" name="situacao" value={filtro.situacao} />
          )}
          <Input
            name="busca"
            defaultValue={filtro.busca}
            placeholder="Buscar pelo nome"
            aria-label="Buscar pelo nome"
            className="w-56"
          />
          <Button type="submit" variant="outline">
            Buscar
          </Button>
        </form>
        <div
          className="flex items-center gap-2"
          aria-label="Filtrar por categoria"
        >
          {(
            [
              ["", "Todas as categorias"],
              ["marketing", "Marketing"],
              ["utilidade", "Utilidade"],
            ] as const
          ).map(([valor, rotulo]) => (
            <Link
              key={valor}
              href={endereco(filtro, { categoria: valor })}
              aria-current={filtro.categoria === valor ? "true" : undefined}
              className={cn(
                CLASSE_PILULA,
                filtro.categoria === valor
                  ? "border-foreground bg-foreground text-background"
                  : "hover:bg-muted",
              )}
            >
              {rotulo}
            </Link>
          ))}
        </div>
      </div>
      {visiveis.length === 0 ? (
        <EstadoVazio
          icone={FileTextIcon}
          titulo="Nenhum modelo com esse filtro"
          descricao="Tire um filtro ou mude a busca."
        />
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>Categoria</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead>Cabeçalho</TableHead>
                <TableHead>Última atualização</TableHead>
                <TableHead>
                  <span className="sr-only">Ações</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visiveis.map((m) => (
                <LinhaModelo
                  key={m.id}
                  modelo={m}
                  atualizadoEm={formatarDataHora(m.atualizadoEm)}
                />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <p className="text-muted-foreground text-xs">
        Situações: {Object.values(ROTULO_SITUACAO).join(", ")}. Mostrando{" "}
        {visiveis.length} de {modelos.length}.
      </p>
    </div>
  );
}
