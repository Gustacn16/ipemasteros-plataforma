import { CircleCheckIcon } from "lucide-react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/componentes/ui/card";
import { gerarOnboardingPendenteAcao } from "../acoes/academico";
import { BotaoAcao } from "./campos";

type Pendente = { id: string; aluno: { id: string; nome: string }; turma: string; tarefaHref: string | null };

const MAXIMO = 8;

/** Visão geral: quem está em turma aberta e ainda não recebeu o onboarding. */
export function CartaoOnboarding({ pendentes, semTarefa, podeEditar }: { pendentes: Pendente[]; semTarefa: number; podeEditar: boolean }) {
  const visiveis = pendentes.slice(0, MAXIMO);
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <CardTitle>Onboarding pendente</CardTitle>
          <CardDescription>
            {pendentes.length === 0
              ? "Todos os alunos ativos das turmas abertas já receberam o onboarding."
              : `${pendentes.length} ${pendentes.length === 1 ? "aluno" : "alunos"} em turmas abertas. Concluir a tarefa marca como realizado.`}
          </CardDescription>
        </div>
        {podeEditar && semTarefa > 0 && (
          <BotaoAcao
            acao={gerarOnboardingPendenteAcao}
            rotulo={`Gerar ${semTarefa} ${semTarefa === 1 ? "tarefa" : "tarefas"}`}
            confirmar={`Criar ${semTarefa} tarefas de onboarding em Tarefas › Acadêmico?`}
          />
        )}
      </CardHeader>
      <CardContent>
        {pendentes.length === 0 ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <CircleCheckIcon className="text-sucesso size-4" /> Nada pendente.
          </p>
        ) : (
          <ul className="divide-border grid divide-y">
            {visiveis.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="grid">
                  <Link href={`/academico/alunos/${p.aluno.id}`} className="font-medium hover:underline">
                    {p.aluno.nome}
                  </Link>
                  <span className="text-muted-foreground text-xs">{p.turma}</span>
                </span>
                {p.tarefaHref ? (
                  <Link href={p.tarefaHref} className="text-muted-foreground text-xs hover:underline">
                    Ver tarefa
                  </Link>
                ) : (
                  <span className="text-muted-foreground text-xs">Sem tarefa</span>
                )}
              </li>
            ))}
            {pendentes.length > MAXIMO && (
              <li className="text-muted-foreground py-2 text-xs">E mais {pendentes.length - MAXIMO}. A lista completa está em Tarefas › Acadêmico.</li>
            )}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
