import type { SituacaoEnvioOficial } from "@/generated/prisma/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/componentes/ui/card";
import { formatarDataHora } from "@/lib/datas";
import type { RelatorioDisparo } from "../oficial/disparos";
import { ReenviarFalhas } from "./form-disparo";

const ROTULO_ENVIO: Record<SituacaoEnvioOficial, string> = {
  pendente: "Na fila",
  enviando: "Enviando",
  enviado: "Enviado",
  entregue: "Entregue",
  lido: "Lido",
  falhou: "Falhou",
  cancelado: "Cancelado",
};

/** Números grandes, botão de reenviar (se houver falhas e o disparo não foi cancelado) e tabela por pessoa. */
export function RelatorioDoDisparo({ relatorio }: { relatorio: RelatorioDisparo }) {
  const c = relatorio.contagens;
  const grandes: [string, number][] = [
    ["Enviadas", c.enviadas],
    ["Entregues", c.entregues],
    ["Lidas", c.lidas],
    ["Respondidas", c.respondidas],
    ["Falhas", c.falhas],
  ];
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {grandes.map(([rotulo, valor]) => (
          <Card key={rotulo}>
            <CardHeader>
              <CardTitle className="text-muted-foreground text-sm font-normal">{rotulo}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className={`text-3xl font-semibold ${rotulo === "Falhas" && valor > 0 ? "text-red-700" : ""}`}>{valor}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      {c.falhas > 0 && relatorio.situacao !== "cancelado" && (
        <div>
          <ReenviarFalhas id={relatorio.id} falhas={c.falhas} />
        </div>
      )}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="px-3 py-2 font-medium">Pessoa</th>
              <th className="px-3 py-2 font-medium">Telefone</th>
              <th className="px-3 py-2 font-medium">Situação</th>
              <th className="px-3 py-2 font-medium">Lida em</th>
              <th className="px-3 py-2 font-medium">Resposta</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {relatorio.pessoas.map((p, i) => (
              <tr key={i}>
                <td className="px-3 py-2">{p.nome}</td>
                <td className="px-3 py-2 whitespace-nowrap">{p.telefone}</td>
                <td className="px-3 py-2">
                  <span className={p.situacao === "falhou" ? "font-medium text-red-700" : undefined}>{ROTULO_ENVIO[p.situacao]}</span>
                  {p.erro && <span className="text-muted-foreground block text-xs">{p.erro}</span>}
                </td>
                <td className="px-3 py-2 whitespace-nowrap">{p.lidoEm ? formatarDataHora(p.lidoEm) : "—"}</td>
                <td className="px-3 py-2">{p.resposta ?? "—"}</td>
              </tr>
            ))}
            {relatorio.pessoas.length === 0 && (
              <tr>
                <td colSpan={5} className="text-muted-foreground px-3 py-4">Este disparo ainda não tem pessoas (elas entram quando ele é aprovado).</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
