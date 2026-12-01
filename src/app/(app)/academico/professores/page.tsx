import { PresentationIcon } from "lucide-react";
import type { Metadata } from "next";
import { ChipSituacao } from "@/componentes/chip-situacao";
import { EstadoVazio } from "@/componentes/estado-vazio";
import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/componentes/ui/table";
import { temPermissao } from "@/lib/permissoes";
import { exigirPermissaoPagina } from "@/lib/sessao";
import { criarProfessorAcao } from "@/modulos/academico/acoes/academico";
import { FormularioAcao } from "@/modulos/academico/componentes/campos";
import { Dialogo } from "@/modulos/academico/componentes/dialogo";
import { AvatarProfessor } from "@/modulos/academico/componentes/avatar-professor";
import { CamposProfessor } from "@/modulos/academico/componentes/formularios";
import { ROTULO_FUNCAO_PROFESSOR } from "@/modulos/academico/esquemas/academico";
import { listarProfessores } from "@/modulos/academico/servicos/professores";

export const metadata: Metadata = { title: "Professores — IPEMaster OS" };

export default async function PaginaProfessores() {
  const usuario = await exigirPermissaoPagina("academico:ver");
  const professores = await listarProfessores(usuario);

  return (
    <div className="grid gap-6">
      {temPermissao(usuario.papel, "academico:gerenciar") && (
        <div>
          <Dialogo rotuloBotao="Novo professor" titulo="Novo professor">
            <FormularioAcao acao={criarProfessorAcao} rotuloBotao="Cadastrar" irPara="/academico/professores/">
              <CamposProfessor />
            </FormularioAcao>
          </Dialogo>
        </div>
      )}
      {professores.length === 0 ? (
        <EstadoVazio icone={PresentationIcon} titulo="Nenhum professor ainda" descricao="Cadastre os professores no botão “Novo professor”." />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Professor</TableHead>
              <TableHead>Área</TableHead>
              <TableHead className="hidden md:table-cell">Especialidade</TableHead>
              <TableHead>Situação</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {professores.map((p) => (
              <TableRow key={p.id} className={p.ativo ? undefined : "opacity-60"}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <AvatarProfessor id={p.id} nome={p.nome} fotoAtualizadaEm={p.fotoAtualizadaEm} />
                    <div className="grid min-w-0 gap-0.5">
                      <Link href={`/academico/professores/${p.id}`} className="font-medium hover:underline">
                        {p.nome}
                      </Link>
                      <span className="text-muted-foreground text-xs">
                        {[ROTULO_FUNCAO_PROFESSOR[p.funcao], p.cidade].filter(Boolean).join(" · ")}
                      </span>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  {p.area ? (
                    <ChipSituacao tom={p.funcao === "coordenador" ? "informacao" : "neutro"} tamanho="sm">
                      {p.area}
                    </ChipSituacao>
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell className="hidden max-w-xs truncate md:table-cell">{p.especialidade ?? "—"}</TableCell>
                <TableCell>
                  <ChipSituacao tom={p.ativo ? "sucesso" : "neutro"} tamanho="sm">
                    {p.ativo ? "Ativo" : "Inativo"}
                  </ChipSituacao>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
