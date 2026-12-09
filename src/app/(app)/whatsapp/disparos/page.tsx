import type { Metadata } from "next";
import { CabecalhoPagina } from "@/componentes/cabecalho-pagina";
import { exigirPermissaoPagina } from "@/lib/sessao";
import { somarDias } from "@/modulos/tarefas/regras/prazo";
import { AbasWhatsapp } from "@/modulos/whatsapp/componentes/abas-whatsapp";
import { NovoDisparo } from "@/modulos/whatsapp/componentes/form-disparo";
import { ListaDisparos } from "@/modulos/whatsapp/componentes/oficial-disparos";
import { listarDisparos } from "@/modulos/whatsapp/oficial/disparos";
import { opcoesDoPublico, rascunhosParaEditar } from "@/modulos/whatsapp/oficial/disparos-tela";
import { estadoModelos, listarModelos } from "@/modulos/whatsapp/oficial/modelos";
import { paraCampoDataHora } from "@/modulos/whatsapp/regras/aviso-tela";

export const metadata: Metadata = { title: "Disparos da API oficial — IPEMaster OS" };
export const dynamic = "force-dynamic";

export default async function PaginaDisparos() {
  const usuario = await exigirPermissaoPagina("whatsapp:oficial");
  const [disparos, rascunhos, modelosTodos, estado, { turmas, produtos }] = await Promise.all([
    listarDisparos(usuario),
    rascunhosParaEditar(usuario),
    listarModelos(usuario),
    estadoModelos(usuario),
    opcoesDoPublico(usuario),
  ]);
  const modelos = modelosTodos
    .filter((m) => m.situacao === "aprovado")
    .map((m) => ({ id: m.id, nome: m.nome, categoria: m.categoria, corpo: m.corpo }));
  // Sugestão para um disparo novo: amanhã às 10:00 de São Paulo.
  const amanha = somarDias(paraCampoDataHora(new Date()).slice(0, 10), 1);

  return (
    <div className="grid max-w-5xl gap-6">
      <CabecalhoPagina
        titulo="Disparos da API oficial"
        descricao="Mensagens em massa com modelos aprovados pela Meta. Só saem depois de aprovadas, entre 8h e 20h."
      />
      <AbasWhatsapp papel={usuario.papel} ativa="disparos" />
      {!estado.configurada && (
        <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-900">
          API oficial não configurada. Você pode montar os disparos, mas nada é enviado até configurar o acesso.
        </p>
      )}
      <div className="flex flex-wrap items-start gap-3">
        <NovoDisparo modelos={modelos} turmas={turmas} produtos={produtos} sugestao={`${amanha}T10:00`} />
      </div>
      <ListaDisparos disparos={disparos} rascunhos={rascunhos} modelos={modelos} turmas={turmas} produtos={produtos} />
    </div>
  );
}
