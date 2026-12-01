import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/componentes/ui/card";
import { temPermissao } from "@/lib/permissoes";
import { exigirPermissaoPagina } from "@/lib/sessao";
import { definirAtivoProfessorAcao, editarProfessorAcao } from "@/modulos/academico/acoes/academico";
import { BotaoAcao, FormularioAcao, Oculto } from "@/modulos/academico/componentes/campos";
import { AvatarProfessor } from "@/modulos/academico/componentes/avatar-professor";
import { dataCurta, ou404 } from "@/modulos/academico/componentes/exibicao";
import { TrocarFotoProfessor } from "@/modulos/academico/componentes/trocar-foto-professor";
import { ROTULO_FUNCAO_PROFESSOR } from "@/modulos/academico/esquemas/academico";
import { CamposProfessor } from "@/modulos/academico/componentes/formularios";
import { obterProfessor } from "@/modulos/academico/servicos/professores";

export const metadata: Metadata = { title: "Professor — IPEMaster OS" };

function Item({ rotulo, valor }: { rotulo: string; valor: string | null }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{rotulo}</dt>
      <dd className="text-sm whitespace-pre-line">{valor || "—"}</dd>
    </div>
  );
}

export default async function PaginaProfessor({ params }: PageProps<"/academico/professores/[id]">) {
  const usuario = await exigirPermissaoPagina("academico:ver");
  const { id } = await params;
  const professor = await ou404(obterProfessor(usuario, id));
  const podeEditar = temPermissao(usuario.papel, "academico:gerenciar");

  return (
    <div className="grid gap-6">
      <Link href="/academico/professores" className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-sm">
        <ArrowLeftIcon className="size-4" /> Professores
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <AvatarProfessor id={professor.id} nome={professor.nome} fotoAtualizadaEm={professor.fotoAtualizadaEm} className="size-16 text-lg" />
          <div className="grid gap-1.5">
            <h2 className="text-xl font-semibold">
              {professor.nome} {!professor.ativo && <span className="text-muted-foreground text-sm font-normal">(inativo)</span>}
            </h2>
            {podeEditar && (
              <div>
                <TrocarFotoProfessor id={professor.id} temFoto={!!professor.fotoAtualizadaEm} />
              </div>
            )}
          </div>
        </div>
        {podeEditar && (
          <BotaoAcao
            acao={definirAtivoProfessorAcao.bind(null, professor.id, !professor.ativo)}
            rotulo={professor.ativo ? "Desativar" : "Ativar"}
          />
        )}
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Dados do professor</CardTitle>
        </CardHeader>
        <CardContent>
          {podeEditar ? (
            <FormularioAcao acao={editarProfessorAcao} rotuloBotao="Salvar">
              <Oculto name="id" value={professor.id} />
              <CamposProfessor professor={professor} />
            </FormularioAcao>
          ) : (
            <dl className="grid gap-3 sm:grid-cols-2">
              <Item rotulo="E-mail" valor={professor.email} />
              <Item rotulo="Função" valor={ROTULO_FUNCAO_PROFESSOR[professor.funcao]} />
              <Item rotulo="Área" valor={professor.area} />
              <Item rotulo="Cidade" valor={professor.cidade} />
              <Item rotulo="Telefone" valor={professor.telefone} />
              <Item rotulo="Data de nascimento" valor={professor.dataNascimento && dataCurta(professor.dataNascimento)} />
              <Item rotulo="CRM" valor={[professor.crm, professor.crmUf].filter(Boolean).join(" / ")} />
              <Item rotulo="Especialidade" valor={professor.especialidade} />
              <Item rotulo="Minicurrículo" valor={professor.miniCurriculo} />
            </dl>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
