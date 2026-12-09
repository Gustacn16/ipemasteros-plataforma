import { CakeIcon, CircleAlertIcon, CircleCheckIcon, ClockIcon, MessageCircleIcon, UserRoundXIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ChipSituacao } from "@/componentes/chip-situacao";
import { Button } from "@/componentes/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/componentes/ui/card";
import { linkWhatsapp, type Aniversario } from "../regras/aniversarios";
import { HORAS_ALERTA_ONBOARDING, textoEspera } from "../regras/alertas";

type Atrasado = { id: string; aluno: { id: string; nome: string }; turma: string; tarefaHref: string | null; horas: number };

const MAXIMO = 5;
const diaMes = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const ficha = (a: Aniversario) => `/academico/${a.tipo === "aluno" ? "alunos" : "professores"}/${a.id}`;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function Bloco({ icone: Icone, classeIcone, titulo, children }: { icone: typeof CakeIcon; classeIcone: string; titulo: ReactNode; children?: ReactNode }) {
  return (
    <section className="grid content-start gap-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Icone className={`size-4 shrink-0 ${classeIcone}`} aria-hidden /> {titulo}
      </h3>
      {children}
    </section>
  );
}

/** Topo da visão geral: só o que pede ação agora. */
export function PainelAlertas({
  atrasados,
  aniversarios,
  diasAniversario,
  semTelefone,
  semNascimento,
}: {
  atrasados: Atrasado[];
  aniversarios: Aniversario[];
  diasAniversario: number;
  semTelefone: number;
  semNascimento: number;
}) {
  const tudoEmDia = atrasados.length === 0 && aniversarios.length === 0 && semTelefone === 0 && semNascimento === 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CircleAlertIcon className="size-4" aria-hidden /> Alertas
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5 md:grid-cols-2">
        {tudoEmDia && (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <CircleCheckIcon className="text-sucesso size-4" aria-hidden /> Tudo em dia.
          </p>
        )}

        {atrasados.length > 0 && (
          <Bloco
            icone={ClockIcon}
            classeIcone="text-perigo"
            titulo={`Onboarding atrasado: ${plural(atrasados.length, "aluno", "alunos")} há mais de ${HORAS_ALERTA_ONBOARDING} h`}
          >
            <ul className="divide-y rounded-md border">
              {atrasados.slice(0, MAXIMO).map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="grid min-w-0 flex-1">
                    <Link href={`/academico/alunos/${a.aluno.id}`} className="truncate font-medium hover:underline">
                      {a.aluno.nome}
                    </Link>
                    <span className="text-muted-foreground truncate text-xs">{a.turma}</span>
                  </span>
                  <ChipSituacao tom="perigo" tamanho="sm">
                    {textoEspera(a.horas)}
                  </ChipSituacao>
                  {a.tarefaHref && (
                    <Link href={a.tarefaHref} className="text-muted-foreground shrink-0 text-xs hover:underline">
                      Ver tarefa
                    </Link>
                  )}
                </li>
              ))}
              {atrasados.length > MAXIMO && (
                <li className="text-muted-foreground px-3 py-2 text-xs">E mais {atrasados.length - MAXIMO}, na lista de onboarding pendente abaixo.</li>
              )}
            </ul>
          </Bloco>
        )}

        {aniversarios.length > 0 && (
          <Bloco icone={CakeIcon} classeIcone="text-informacao" titulo={`Aniversários: hoje e nos próximos ${diasAniversario} dias`}>
            <ul className="divide-y rounded-md border">
              {aniversarios.slice(0, MAXIMO).map((a) => {
                const whatsapp = linkWhatsapp(a.telefone);
                return (
                  <li key={`${a.tipo}-${a.id}`} className={`flex items-center gap-3 px-3 py-2 text-sm ${a.hoje ? "bg-primary/5" : ""}`}>
                    <span className="text-muted-foreground w-11 shrink-0 tabular-nums">{a.hoje ? "Hoje" : diaMes(a.dia)}</span>
                    <Link href={ficha(a)} className="min-w-0 flex-1 truncate font-medium hover:underline">
                      {a.nome}
                      {a.tipo === "professor" && <span className="text-muted-foreground font-normal"> · professor</span>}
                    </Link>
                    {whatsapp && (
                      <Button variant="outline" size="sm" asChild>
                        <a href={whatsapp} target="_blank" rel="noopener noreferrer" aria-label={`Abrir WhatsApp de ${a.nome}`}>
                          <MessageCircleIcon /> <span className="hidden sm:inline">WhatsApp</span>
                        </a>
                      </Button>
                    )}
                  </li>
                );
              })}
              {aniversarios.length > MAXIMO && <li className="text-muted-foreground px-3 py-2 text-xs">E mais {aniversarios.length - MAXIMO}.</li>}
            </ul>
          </Bloco>
        )}

        {(semTelefone > 0 || semNascimento > 0) && (
          <Bloco icone={UserRoundXIcon} classeIcone="text-atencao" titulo="Cadastro incompleto dos alunos ativos">
            <ul className="text-muted-foreground grid gap-1 text-sm">
              {semTelefone > 0 && <li>{plural(semTelefone, "aluno sem telefone", "alunos sem telefone")}</li>}
              {semNascimento > 0 && <li>{plural(semNascimento, "aluno sem data de nascimento", "alunos sem data de nascimento")} (o aniversário não aparece)</li>}
              <li>
                <Link href="/academico/alunos" className="text-foreground text-xs hover:underline">
                  Ver alunos →
                </Link>
              </li>
            </ul>
          </Bloco>
        )}
      </CardContent>
    </Card>
  );
}
