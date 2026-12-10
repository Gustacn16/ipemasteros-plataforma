import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CabecalhoPagina } from "@/componentes/cabecalho-pagina";
import { Badge } from "@/componentes/ui/badge";
import { ErroNegocio } from "@/lib/erros";
import { exigirPermissaoPagina } from "@/lib/sessao";
import { AbasWhatsapp } from "@/modulos/whatsapp/componentes/abas-whatsapp";
import { ROTULO_SITUACAO_DISPARO } from "@/modulos/whatsapp/componentes/oficial-disparos";
import { RelatorioDoDisparo } from "@/modulos/whatsapp/componentes/relatorio-disparo";
import { resumoCampanhaCrm } from "@/modulos/whatsapp/oficial/crm";
import {
  relatorioDisparo,
  type RelatorioDisparo,
} from "@/modulos/whatsapp/oficial/disparos";

export const metadata: Metadata = {
  title: "Relatório do disparo — IPEMaster OS",
};
export const dynamic = "force-dynamic";

export default async function PaginaRelatorioDisparo({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const usuario = await exigirPermissaoPagina("whatsapp:oficial");
  const { id } = await params;
  let relatorio: RelatorioDisparo;
  try {
    relatorio = await relatorioDisparo(usuario, id);
  } catch (e) {
    if (e instanceof ErroNegocio) notFound();
    throw e;
  }
  // O resumo do CRM só enriquece o relatório: se falhar, a página abre sem os botões.
  const botoes = await resumoCampanhaCrm(usuario, id)
    .then((r) => r.porBotao)
    .catch((e) => {
      console.error("Resumo do CRM do disparo falhou:", e);
      return [];
    });
  return (
    <div className="grid max-w-5xl gap-6">
      <CabecalhoPagina
        titulo={relatorio.titulo}
        descricao="Relatório do disparo, pessoa por pessoa."
      />
      <AbasWhatsapp papel={usuario.papel} ativa="disparos" />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Link
          href="/whatsapp/disparos"
          className="underline-offset-4 hover:underline"
        >
          ← Voltar aos disparos
        </Link>
        <Badge variant="secondary">
          {ROTULO_SITUACAO_DISPARO[relatorio.situacao]}
        </Badge>
      </div>
      <RelatorioDoDisparo relatorio={relatorio} botoes={botoes} />
    </div>
  );
}
