import { FileTextIcon } from "lucide-react";
import { EstadoVazio } from "@/componentes/estado-vazio";
import { Badge } from "@/componentes/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/componentes/ui/card";
import type { SituacaoModeloOficial } from "@/generated/prisma/client";
import type { ModeloNaTela } from "../oficial/modelos";
import { FormModelo } from "./form-modelo";
import { PreviaModelo } from "./previa-modelo";

const ROTULO: Record<SituacaoModeloOficial, string> = {
  rascunho: "Rascunho",
  em_analise: "Em análise",
  aprovado: "Aprovado",
  recusado: "Recusado",
  pausado: "Pausado",
  desativado: "Desativado",
};

function variante(s: SituacaoModeloOficial) {
  if (s === "aprovado") return "default" as const;
  if (s === "recusado" || s === "desativado") return "destructive" as const;
  if (s === "pausado") return "outline" as const;
  return "secondary" as const;
}

/** Cartões dos modelos. Só o formulário (nos modelos editáveis) roda no cliente. */
export function ListaModelos({ modelos }: { modelos: ModeloNaTela[] }) {
  if (modelos.length === 0) {
    return <EstadoVazio icone={FileTextIcon} titulo="Nenhum modelo" descricao='Use "Novo modelo" para criar o primeiro.' />;
  }
  return (
    <div className="grid gap-4">
      {modelos.map((m) => {
        const editavel = m.situacao === "rascunho" || m.situacao === "recusado";
        return (
          <Card key={m.id}>
            <CardHeader>
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>{m.nome}</CardTitle>
                <Badge variant="outline">{m.categoria === "marketing" ? "Marketing" : "Utilidade"}</Badge>
                <Badge variant={variante(m.situacao)}>{ROTULO[m.situacao]}</Badge>
                {m.sugestao && <Badge variant="outline">Sugestão</Badge>}
              </div>
            </CardHeader>
            <CardContent className="grid gap-3">
              {m.situacao === "recusado" && m.motivo && (
                <p role="alert" className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900">
                  Motivo da recusa: {m.motivo}
                </p>
              )}
              {editavel ? (
                <details>
                  <summary className="cursor-pointer text-sm underline-offset-4 hover:underline">Ver e editar</summary>
                  <div className="mt-3">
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
                  </div>
                </details>
              ) : (
                <PreviaModelo dados={m} />
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
