import type { Metadata } from "next";
import { CabecalhoPagina } from "@/componentes/cabecalho-pagina";
import { formatarDataHora } from "@/lib/datas";
import { exigirPermissaoPagina } from "@/lib/sessao";
import { AbasWhatsapp } from "@/modulos/whatsapp/componentes/abas-whatsapp";
import { NovoModelo, SincronizarModelos } from "@/modulos/whatsapp/componentes/form-modelo";
import { ListaModelos, type FiltroModelos } from "@/modulos/whatsapp/componentes/oficial-modelos";
import { estadoModelos, listarModelos } from "@/modulos/whatsapp/oficial/modelos";

export const metadata: Metadata = { title: "Modelos da API oficial — IPEMaster OS" };
export const dynamic = "force-dynamic";

const SITUACOES = ["rascunho", "em_analise", "aprovado", "recusado", "pausado", "desativado"] as const;

export default async function PaginaModelos({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const usuario = await exigirPermissaoPagina("whatsapp:oficial");
  const bruto = await searchParams;
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const p = { busca: um(bruto.busca), categoria: um(bruto.categoria), situacao: um(bruto.situacao) };
  const filtro: FiltroModelos = {
    busca: p.busca.trim().slice(0, 100),
    categoria: p.categoria === "marketing" || p.categoria === "utilidade" ? p.categoria : "",
    situacao: SITUACOES.find((s) => s === p.situacao) ?? "",
  };
  const [modelos, estado] = await Promise.all([listarModelos(usuario), estadoModelos(usuario)]);

  return (
    <div className="grid max-w-6xl gap-6">
      <CabecalhoPagina
        titulo="Modelos da API oficial"
        descricao="Mensagens aprovadas pela Meta, usadas nos disparos. Depois de enviado, o modelo só muda com a resposta da Meta."
      />
      <AbasWhatsapp papel={usuario.papel} ativa="modelos" />
      {!estado.configurada && (
        <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-900">
          API oficial não configurada. Você pode montar os modelos, mas só envia para a Meta depois de configurar o acesso.
        </p>
      )}
      <div className="flex flex-wrap items-start gap-3">
        <NovoModelo />
        <SincronizarModelos desabilitado={!estado.configurada} />
        <span className="text-muted-foreground self-center text-xs">
          {estado.sincronizadoEm ? `Sincronizado em ${formatarDataHora(estado.sincronizadoEm)}` : "Ainda não sincronizado"}
        </span>
      </div>
      <ListaModelos modelos={modelos} filtro={filtro} />
    </div>
  );
}
