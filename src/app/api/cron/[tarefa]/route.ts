import { NextResponse } from "next/server";
import { segredoValido } from "@/lib/cron";
import { importarMetaAds } from "@/modulos/comercial/servicos/importacao-meta";
import { atualizarInstagram } from "@/modulos/conteudo/servicos/atualizacao-instagram";
import { recalcularMetricas } from "@/modulos/whatsapp/servicos/metricas";
import { limparWhatsapp } from "@/modulos/whatsapp/servicos/limpeza";
import { gerarRascunhosDaSemana } from "@/modulos/whatsapp/servicos/avisos-rascunho";
import { conferirEventosMudados, dispararAvisosDaHora } from "@/modulos/whatsapp/servicos/avisos-envio";
import { enviarLoteOficial, sincronizarOficialSeVencido } from "@/modulos/whatsapp/oficial/envio";
import { coletarLotes, criarLoteDoDia } from "@/modulos/whatsapp/servicos/lote-ia";
import { criarLoteAvaliacoes } from "@/modulos/whatsapp/servicos/lote-avaliacao";
import { descreverErro } from "@/modulos/nexu/servicos/descrever-erro";
import { limparConversasAntigas } from "@/modulos/nexu/servicos/limpeza";
import { fotoDiaria, iniciarColeta } from "@/modulos/espiao/servicos/coleta";
import { limparEspiaoAntigo } from "@/modulos/espiao/servicos/limpeza";

// Jobs agendados (docs/02-arquitetura.md): o cron da Hostinger chama
// GET /api/cron/<tarefa> com "Authorization: Bearer $CRON_SECRET".
export const dynamic = "force-dynamic";

/** Retenção de 90 dias das conversas do Nexu. Nunca lança: falhar aqui não muda o resultado da importação. */
async function limparConversasNexu(): Promise<void> {
  try {
    const apagadas = await limparConversasAntigas();
    console.info("[nexu] conversas antigas apagadas:", apagadas);
  } catch (e) {
    console.error("[nexu] falha na limpeza de conversas:", e instanceof Error ? e.name : "desconhecido");
  }
}

const TAREFAS: Record<string, () => Promise<Record<string, unknown>>> = {
  "importar-meta-ads": async () => {
    try {
      const r = await importarMetaAds({ origem: "agendada" });
      // A mensagem de erro fica na tela da integração, não na resposta.
      return { ok: r.status === "concluida", status: r.status, registros: r.registros };
    } finally {
      // Roda mesmo se a importação lançar: a limpeza pega carona neste cron diário.
      await limparConversasNexu();
    }
  },
  "importar-instagram": async () => {
    const r = await atualizarInstagram({ tipo: "completa", origem: "agendada" });
    return { ok: r.status === "concluida", status: r.status, registros: r.registros };
  },
  "limpar-whatsapp": async () => {
    // Só contagens na resposta: nada de mensagem, telefone ou nome.
    const r = await limparWhatsapp();
    return {
      ok: true,
      provisorias: r.provisorias,
      antigas: r.antigas,
      metricasAntigas: r.metricasAntigas,
      avaliacoesAntigas: r.avaliacoesAntigas,
      religados: r.religados,
      conversasVazias: r.conversasVazias,
      contatosVazios: r.contatosVazios,
    };
  },
  espiao: async () => {
    try {
      // Todo dia: seguidores, posts e métricas (barato, sem IA). Falhar aqui não impede a coleta.
      const diaria = await fotoDiaria().catch((e) => {
        console.error("[espiao] falha na leitura diária:", e instanceof Error ? e.name : "desconhecido");
        return null;
      });
      // A coleta semanal roda até o fim DENTRO da chamada: em segundo plano a Hostinger pode encerrar
      // o processo no meio. O cron precisa de um --max-time folgado (runbook do espião).
      const r = await iniciarColeta({ origem: "agendada", usuarioId: null });
      const status = r.execucao ? await r.execucao : null;
      return { ok: true, diaria, iniciou: r.iniciou, motivo: r.motivo ?? null, status };
    } finally {
      // Retenção de 18 meses; nunca lança.
      await limparEspiaoAntigo()
        .then((r) => console.info("[espiao] limpeza:", r))
        .catch((e) => console.error("[espiao] falha na limpeza:", e instanceof Error ? e.name : "desconhecido"));
    }
  },
  // Só contagens na resposta.
  "metricas-whatsapp": async () => ({ ok: true, ...(await recalcularMetricas()) }),
  "ia-whatsapp": async () => {
    // Resumos primeiro (o gasto deles entra na reserva das avaliações); a falha deles não barra as avaliações.
    let resumos: Record<string, unknown>;
    try {
      resumos = await criarLoteDoDia();
    } catch (e) {
      console.error("[whatsapp] falha no lote de resumos:", descreverErro(e));
      resumos = { criado: false, motivo: "erro" };
    }
    const avaliacoes = await criarLoteAvaliacoes();
    return { ok: true, resumos, avaliacoes };
  },
  "coletar-ia-whatsapp": async () => ({ ok: true, ...(await coletarLotes()) }),
  "envios-whatsapp": async () => {
    // A cada 5 min, em sequência. Só contagens na resposta: nada de texto do aviso nem jid.
    const agora = new Date();
    const feito: Record<string, unknown> = {};
    let ok = true;
    try {
      // Falha nos rascunhos não segura os envios já aprovados.
      try {
        feito.rascunhos = await gerarRascunhosDaSemana(agora);
      } catch (e) {
        console.error("[whatsapp] falha nos rascunhos de aviso:", descreverErro(e));
        feito.rascunhos = { criados: 0, motivo: "erro" };
      }
      // Conferir o evento vem antes de disparar: se falhar, nada é enviado nesta rodada.
      feito.eventos = await conferirEventosMudados(agora);
      feito.envios = await dispararAvisosDaHora(agora);
    } catch (e) {
      // Só o tipo e o código do erro: a mensagem pode trazer dados do aviso.
      console.error("[whatsapp] falha nos envios de aviso:", descreverErro(e));
      ok = false;
    }
    // API oficial num try próprio: falhar aqui não muda o resultado dos avisos, e vice-versa.
    try {
      feito.oficial = await enviarLoteOficial(agora);
    } catch (e) {
      console.error("[whatsapp-oficial] falha no lote de envios:", descreverErro(e));
      feito.oficial = { configurada: true, erro: true };
    }
    // Uma vez por hora: modelos e estado do número (nunca lança).
    await sincronizarOficialSeVencido(agora);
    return { ok, ...feito };
  },
  "importar-stories-instagram": async () => {
    const r = await atualizarInstagram({ tipo: "stories", origem: "agendada" });
    return { ok: r.status === "concluida", status: r.status, registros: r.registros };
  },
};

export async function GET(request: Request, { params }: RouteContext<"/api/cron/[tarefa]">) {
  if (!segredoValido(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const { tarefa } = await params;
  const executar = TAREFAS[tarefa];
  if (!executar) return NextResponse.json({ ok: false }, { status: 404 });
  return NextResponse.json(await executar());
}
