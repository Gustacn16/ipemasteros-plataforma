import Link from "next/link";
import { SendIcon } from "lucide-react";
import { EstadoVazio } from "@/componentes/estado-vazio";
import { Badge } from "@/componentes/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/componentes/ui/card";
import type { SituacaoDisparoOficial } from "@/generated/prisma/client";
import { formatarDataHora } from "@/lib/datas";
import type { DisparoNaLista } from "../oficial/disparos";
import type { DisparoParaEditar } from "../oficial/disparos-tela";
import { CancelarDisparo, FormDisparo, type ModeloOpcao, type Opcao } from "./form-disparo";

export const ROTULO_SITUACAO_DISPARO: Record<SituacaoDisparoOficial, string> = {
  rascunho: "Rascunho",
  aprovado: "Aprovado",
  enviando: "Enviando",
  concluido: "Concluído",
  cancelado: "Cancelado",
};

function variante(s: SituacaoDisparoOficial) {
  if (s === "aprovado" || s === "concluido") return "default" as const;
  if (s === "cancelado") return "outline" as const;
  return "secondary" as const;
}

/** Cartões dos disparos. Só o formulário (nos rascunhos) e o botão de cancelar rodam no cliente. */
export function ListaDisparos({
  disparos,
  rascunhos,
  modelos,
  turmas,
  produtos,
}: {
  disparos: DisparoNaLista[];
  rascunhos: Record<string, DisparoParaEditar>;
  modelos: ModeloOpcao[];
  turmas: Opcao[];
  produtos: Opcao[];
}) {
  if (disparos.length === 0) {
    return <EstadoVazio icone={SendIcon} titulo="Nenhum disparo" descricao='Use "Novo disparo" para criar o primeiro.' />;
  }
  return (
    <div className="grid gap-4">
      {disparos.map((d) => {
        const c = d.contagens;
        const rascunho = rascunhos[d.id];
        return (
          <Card key={d.id}>
            <CardHeader>
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>
                  <Link href={`/whatsapp/disparos/${d.id}`} className="underline-offset-4 hover:underline">
                    {d.titulo}
                  </Link>
                </CardTitle>
                <Badge variant={variante(d.situacao)}>{ROTULO_SITUACAO_DISPARO[d.situacao]}</Badge>
                <span className="text-muted-foreground text-sm">{formatarDataHora(d.agendadoPara)}</span>
              </div>
              <p className="text-muted-foreground text-sm">Modelo: {d.modeloNome}</p>
            </CardHeader>
            <CardContent className="grid gap-3">
              {d.situacao !== "rascunho" && (
                <p className="text-sm">
                  {c.enviadas} enviadas · {c.entregues} entregues · {c.lidas} lidas ·{" "}
                  <span className={c.falhas > 0 ? "font-medium text-red-700" : undefined}>{c.falhas} falhas</span>
                  {c.pendentes > 0 ? ` · ${c.pendentes} na fila` : ""}
                </p>
              )}
              {rascunho && (
                <details>
                  <summary className="cursor-pointer text-sm underline-offset-4 hover:underline">Ver e editar</summary>
                  <div className="mt-3">
                    <FormDisparo disparo={rascunho} modelos={modelos} turmas={turmas} produtos={produtos} />
                  </div>
                </details>
              )}
              {(d.situacao === "aprovado" || d.situacao === "enviando") && (
                <div>
                  <CancelarDisparo id={d.id} />
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
