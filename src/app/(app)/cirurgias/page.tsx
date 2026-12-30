import type { Metadata } from "next";
import { temPermissao } from "@/lib/permissoes";
import { exigirPermissaoPagina } from "@/lib/sessao";
import { PainelCirurgias } from "@/modulos/cirurgias/componentes/painel-cirurgias";
import { ehCirurgico } from "@/modulos/cirurgias/regras/cirurgia";
import { painelCirurgias } from "@/modulos/cirurgias/servicos/cirurgias";
import { listarCanais } from "@/modulos/comercial/servicos/canais";
import { listarProdutosParaVenda } from "@/modulos/comercial/servicos/produtos";
import { listarVendedores } from "@/modulos/comercial/servicos/vendas";

export const metadata: Metadata = { title: "Cirurgias — IPEMaster OS" };

export default async function PaginaCirurgias() {
  const usuario = await exigirPermissaoPagina("cirurgias:ver");
  const registraVenda = temPermissao(usuario.papel, "comercial:registrar_venda");
  const [dados, venda] = await Promise.all([
    painelCirurgias(usuario),
    registraVenda ? Promise.all([listarProdutosParaVenda(), listarVendedores(), listarCanais()]) : null,
  ]);
  return (
    <PainelCirurgias
      dados={dados}
      podeGerenciar={temPermissao(usuario.papel, "cirurgias:gerenciar")}
      podeGerenciarDatas={temPermissao(usuario.papel, "cirurgias:gerenciar_datas")}
      opcoesVenda={
        venda && {
          produtos: venda[0].filter(ehCirurgico),
          vendedores: venda[1],
          canais: venda[2].filter((c) => c.ativo),
          usuario: { id: usuario.id, nome: usuario.nome },
          podeEscolherVendedor: temPermissao(usuario.papel, "comercial:gerenciar_vendas"),
          hoje: dados.hoje,
          datasCirurgia: dados.datas.filter((d) => d.livres > 0 && d.dia >= dados.hoje),
        }
      }
    />
  );
}
