import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/componentes/ui/card";
import type { obterAjustesOficial } from "../oficial/ajustes";
import { limiteDoTier } from "../oficial/regras";
import { formatarMicroUsd } from "../regras/dinheiro";
import { FormAjustesOficial, LigarAvisosMeta } from "./form-ajustes-oficial";

const usd = (micro: number) => micro / 1_000_000;
const preco = (micro: number) => `US$ ${new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(usd(micro))}`;

export function CartaoApiOficial({ ajustes }: { ajustes: Awaited<ReturnType<typeof obterAjustesOficial>> }) {
  const { estado } = ajustes;
  return (
    <Card>
      <CardHeader>
        <CardTitle>API oficial</CardTitle>
        <CardDescription>Número oficial da Meta, avisos de entrega e limite de gasto dos disparos.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {!ajustes.configurada ? (
          <p className="text-sm font-medium text-amber-900">API oficial não configurada.</p>
        ) : estado ? (
          <ul className="grid gap-1 text-sm">
            <li>Nome: {estado.nome}</li>
            <li>Telefone: {estado.telefone}</li>
            <li>Qualidade: {estado.qualidade}</li>
            <li>Limite do dia: {limiteDoTier(estado.limiteTier)} conversas</li>
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">Ainda não lemos o estado do número. A leitura acontece a cada hora.</p>
        )}

        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>
            Avisos da Meta (webhook):{" "}
            <strong>{ajustes.webhookPronto ? "variáveis prontas" : "faltam WHATSAPP_OFICIAL_APP_SECRET e/ou WHATSAPP_OFICIAL_VERIFICACAO"}</strong>
          </span>
          <LigarAvisosMeta desabilitado={!ajustes.configurada} />
        </div>

        <p className="text-sm">
          Gasto do mês: {formatarMicroUsd(ajustes.gastoDoMesMicroUsd)} de {formatarMicroUsd(ajustes.limiteMicroUsd)} · utilidade{" "}
          {preco(ajustes.precos.utilidade)} · marketing {preco(ajustes.precos.marketing)} por mensagem
        </p>
        <FormAjustesOficial
          key={`${ajustes.precos.utilidade}-${ajustes.precos.marketing}-${ajustes.limiteMicroUsd}`}
          utilidadeUsd={usd(ajustes.precos.utilidade)}
          marketingUsd={usd(ajustes.precos.marketing)}
          limiteUsd={usd(ajustes.limiteMicroUsd)}
        />
      </CardContent>
    </Card>
  );
}
