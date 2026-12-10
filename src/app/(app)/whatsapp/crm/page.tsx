import type { Metadata } from "next";
import { CabecalhoPagina } from "@/componentes/cabecalho-pagina";
import { ErroNegocio } from "@/lib/erros";
import { exigirPermissaoPagina } from "@/lib/sessao";
import { listarUsuarios } from "@/modulos/core/servicos/usuarios";
import { AbasWhatsapp } from "@/modulos/whatsapp/componentes/abas-whatsapp";
import { FiltrosCrm } from "@/modulos/whatsapp/componentes/filtros-crm";
import { QuadroCrm } from "@/modulos/whatsapp/componentes/quadro-crm";
import {
  listarTagsCrm,
  quadroCrm,
  resumoCampanhaCrm,
} from "@/modulos/whatsapp/oficial/crm";
import { listarDisparos } from "@/modulos/whatsapp/oficial/disparos";

export const metadata: Metadata = { title: "CRM das respostas — IPEMaster OS" };
export const dynamic = "force-dynamic";

type Busca = Record<string, string | string[] | undefined>;
const LIMITE_PADRAO = 50;
const PASSO = 50;

const um = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v) ?? "";

export default async function PaginaCrm({
  searchParams,
}: {
  searchParams: Promise<Busca>;
}) {
  const usuario = await exigirPermissaoPagina("whatsapp:oficial");
  const busca = await searchParams;
  const campanha = um(busca.campanha);
  const tagPedida = um(busca.tag);
  const responsavel = um(busca.responsavel);
  const texto = um(busca.busca).slice(0, 100);
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(um(busca.desde))
    ? um(busca.desde)
    : "";
  const desdeData = desde ? new Date(`${desde}T00:00:00-03:00`) : undefined;
  const pedido = Number.parseInt(um(busca.limite), 10);
  const limite =
    Number.isFinite(pedido) && pedido > 0
      ? Math.min(pedido, 500)
      : LIMITE_PADRAO;

  const tags = await listarTagsCrm(usuario);
  // Tag apagada (link antigo): ignora o filtro em vez de mostrar um quadro vazio.
  const tag = tags.some((t) => t.id === tagPedida) ? tagPedida : "";
  const [{ colunas, totais }, usuarios, disparos] = await Promise.all([
    quadroCrm(usuario, {
      disparoId: campanha || undefined,
      tagId: tag || undefined,
      responsavelId: responsavel || undefined,
      busca: texto || undefined,
      desde:
        desdeData && !Number.isNaN(desdeData.getTime()) ? desdeData : undefined,
      limite,
    }),
    listarUsuarios(),
    listarDisparos(usuario),
  ]);
  const resumo = campanha
    ? await resumoCampanhaCrm(usuario, campanha).catch((e) =>
        e instanceof ErroNegocio ? null : Promise.reject(e),
      )
    : null;
  const campanhaEscolhida = disparos.find((d) => d.id === campanha);

  const proximo = new URLSearchParams();
  for (const [k, v] of Object.entries({
    campanha,
    tag,
    responsavel,
    busca: texto,
    desde,
  }))
    if (v) proximo.set(k, v);
  proximo.set("limite", String(Math.min(limite + PASSO, 500)));

  const ativos = usuarios
    .filter((u) => u.ativo)
    .map((u) => ({ id: u.id, nome: u.nome }));

  return (
    <div className="grid max-w-full gap-6">
      <CabecalhoPagina
        titulo="CRM das respostas"
        descricao="Quem respondeu aos disparos da API oficial. Arraste o cartão para mudar a etapa; responda pelo aplicativo da Meta."
      />
      <AbasWhatsapp papel={usuario.papel} ativa="crm" />
      <FiltrosCrm
        valores={{ campanha, tag, responsavel, busca: texto, desde }}
        campanhas={disparos.map((d) => ({ id: d.id, titulo: d.titulo }))}
        tags={tags}
        usuarios={ativos}
        responsavelAusente={
          responsavel && !ativos.some((u) => u.id === responsavel)
            ? responsavel
            : null
        }
      />
      {resumo && (
        <section
          aria-label="Resumo da campanha"
          className="bg-muted/40 grid gap-2 rounded-xl border p-3 text-sm"
        >
          <p className="font-medium">
            {campanhaEscolhida?.titulo ?? "Campanha"}
          </p>
          <ul className="flex flex-wrap gap-x-5 gap-y-1">
            <li>
              Enviados:{" "}
              <strong className="tabular-nums">{resumo.enviados}</strong>
            </li>
            <li>
              Entregues:{" "}
              <strong className="tabular-nums">{resumo.entregues}</strong>
            </li>
            <li>
              Lidos: <strong className="tabular-nums">{resumo.lidos}</strong>
            </li>
            <li>
              Responderam:{" "}
              <strong className="tabular-nums">{resumo.responderam}</strong>
            </li>
            {resumo.porBotao.map((b) => (
              <li key={b.texto}>
                “{b.texto}”:{" "}
                <strong className="tabular-nums">{b.quantidade}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}
      <QuadroCrm
        colunas={colunas}
        totais={totais}
        usuarios={ativos}
        tags={tags}
        agora={new Date()}
        filtrado={Boolean(campanha || tag || responsavel || texto || desde)}
        podeVerMais={limite < 500}
        hrefVerMais={`/whatsapp/crm?${proximo.toString()}`}
      />
    </div>
  );
}
