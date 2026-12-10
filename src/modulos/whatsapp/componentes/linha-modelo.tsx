"use client";

import {
  AlertTriangleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
} from "lucide-react";
import { useState } from "react";
import { cn } from "cn";
import { Badge } from "@/componentes/ui/badge";
import { TableCell, TableRow } from "@/componentes/ui/table";
import type { ModeloNaTela } from "../oficial/modelos";
import { FormModelo } from "./form-modelo";
import { PreviaModelo } from "./previa-modelo";
import {
  CLASSE_SITUACAO,
  ROTULO_CABECALHO,
  ROTULO_CATEGORIA,
  ROTULO_SITUACAO,
} from "./rotulos-modelo";

/** Uma linha da tabela de modelos; ao abrir, mostra o formulário (editável) ou a prévia logo abaixo. */
export function LinhaModelo({
  modelo: m,
  atualizadoEm,
}: {
  modelo: ModeloNaTela;
  atualizadoEm: string;
}) {
  const [aberta, setAberta] = useState(false);
  const editavel = m.situacao === "rascunho" || m.situacao === "recusado";
  const previa = m.corpo.replace(/\s+/g, " ").trim();
  return (
    <>
      <TableRow>
        <TableCell className="max-w-[18rem] min-w-[12rem] whitespace-normal">
          <div className="flex items-center gap-2">
            <span className="font-medium break-all">{m.nome}</span>
            {m.sugestao && <Badge variant="outline">Sugestão</Badge>}
          </div>
          <p className="text-muted-foreground truncate text-xs">
            {previa || "Sem texto ainda"}
          </p>
          {m.categoriaMudouEm && (
            <p className="mt-1 flex items-start gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200">
              <AlertTriangleIcon
                className="mt-0.5 size-3 shrink-0"
                aria-hidden
              />
              A Meta mudou a categoria para {ROTULO_CATEGORIA[m.categoria]}
            </p>
          )}
          {m.situacao === "recusado" && m.motivo && (
            <p
              role="alert"
              className="mt-1 text-xs font-medium text-red-700 dark:text-red-300"
            >
              Motivo da recusa: {m.motivo}
            </p>
          )}
        </TableCell>
        <TableCell>{ROTULO_CATEGORIA[m.categoria]}</TableCell>
        <TableCell>
          <Badge
            variant="outline"
            className={cn("border-transparent", CLASSE_SITUACAO[m.situacao])}
          >
            {ROTULO_SITUACAO[m.situacao]}
          </Badge>
        </TableCell>
        <TableCell>{ROTULO_CABECALHO[m.cabecalho]}</TableCell>
        <TableCell className="whitespace-nowrap">{atualizadoEm}</TableCell>
        <TableCell>
          <button
            type="button"
            aria-expanded={aberta}
            onClick={() => setAberta((v) => !v)}
            className="inline-flex items-center gap-1 text-sm whitespace-nowrap underline-offset-4 hover:underline"
          >
            {aberta ? (
              <ChevronDownIcon className="size-4" aria-hidden />
            ) : (
              <ChevronRightIcon className="size-4" aria-hidden />
            )}
            {aberta ? "Fechar" : editavel ? "Ver e editar" : "Abrir"}
          </button>
        </TableCell>
      </TableRow>
      {aberta && (
        <TableRow>
          <TableCell colSpan={6} className="bg-muted/30 whitespace-normal">
            {editavel ? (
              <FormModelo
                modelo={{
                  id: m.id,
                  nome: m.nome,
                  categoria: m.categoria,
                  cabecalho: m.cabecalho,
                  cabecalhoTexto: m.cabecalhoTexto,
                  midiaId: m.midiaId,
                  midiaNome: m.midiaNome,
                  corpo: m.corpo,
                  exemplos: m.exemplos,
                  rodape: m.rodape,
                  botoes: m.botoes,
                  nomeTravado: m.enviadoParaAprovacaoEm !== null,
                }}
              />
            ) : (
              <PreviaModelo dados={m} />
            )}
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
