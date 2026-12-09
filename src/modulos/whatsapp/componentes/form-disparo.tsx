"use client";

import { useState, useTransition } from "react";
import { Button } from "@/componentes/ui/button";
import { Input } from "@/componentes/ui/input";
import { avisar } from "@/modulos/tarefas/componentes/avisar";
import {
  aprovarDisparoAcao,
  cancelarDisparoAcao,
  previaDisparoAcao,
  reenviarFalhasAcao,
  salvarDisparoAcao,
} from "../acoes/oficial-disparos";
import { variaveisDoTexto, type CampoVariavel } from "../oficial/regras";

export type ModeloOpcao = { id: string; nome: string; categoria: "utilidade" | "marketing"; corpo: string };
export type Opcao = { id: string; nome: string };
export type DadosFormDisparo = {
  id?: string;
  titulo: string;
  modeloId: string;
  publico: { tipo: "turma"; turmaId: string } | { tipo: "produto"; produtoId: string } | { tipo: "digitados"; telefones: string[] };
  variaveis: Record<string, { campo: CampoVariavel } | { fixo: string }>;
  /** `YYYY-MM-DDTHH:MM`, horário de São Paulo. */
  agendadoPara: string;
};

const CAMPOS: { valor: CampoVariavel; rotulo: string }[] = [
  { valor: "nome", rotulo: "Nome" },
  { valor: "primeiro_nome", rotulo: "Primeiro nome" },
  { valor: "turma", rotulo: "Turma" },
  { valor: "data_formatura", rotulo: "Data de formatura" },
];

type Linha = { modo: "fixo" | "campo"; fixo: string; campo: CampoVariavel };
type Previa = NonNullable<Awaited<ReturnType<typeof previaDisparoAcao>>["dados"]>;

const usd = (micro: number) => `US$ ${(micro / 1_000_000).toFixed(2).replace(".", ",")}`;
const SELECT = "border-input bg-background h-9 w-full max-w-sm rounded-md border px-3 text-sm";

function linhasIniciais(v: DadosFormDisparo["variaveis"]): Record<string, Linha> {
  return Object.fromEntries(
    Object.entries(v).map(([n, x]) => [n, "fixo" in x ? { modo: "fixo", fixo: x.fixo, campo: "nome" } : { modo: "campo", fixo: "", campo: x.campo }]),
  );
}

/** Formulário de um disparo: modelo, público, variáveis, data e hora; prévia, salvar, aprovar e cancelar. */
export function FormDisparo({
  disparo,
  modelos,
  turmas,
  produtos,
  aoConcluir,
}: {
  disparo: DadosFormDisparo;
  modelos: ModeloOpcao[];
  turmas: Opcao[];
  produtos: Opcao[];
  aoConcluir?: () => void;
}) {
  const [titulo, setTitulo] = useState(disparo.titulo);
  const [modeloId, setModeloId] = useState(disparo.modeloId);
  const [tipo, setTipo] = useState<"turma" | "produto" | "digitados">(disparo.publico.tipo);
  const [turmaId, setTurmaId] = useState(disparo.publico.tipo === "turma" ? disparo.publico.turmaId : "");
  const [produtoId, setProdutoId] = useState(disparo.publico.tipo === "produto" ? disparo.publico.produtoId : "");
  const [numeros, setNumeros] = useState(disparo.publico.tipo === "digitados" ? disparo.publico.telefones.join("\n") : "");
  const [linhas, setLinhas] = useState<Record<string, Linha>>(() => linhasIniciais(disparo.variaveis));
  const [agendadoPara, setAgendadoPara] = useState(disparo.agendadoPara);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [pendente, executar] = useTransition();

  const modelo = modelos.find((m) => m.id === modeloId);
  const variaveis = modelo ? variaveisDoTexto(modelo.corpo) : [];

  const linha = (n: number): Linha => linhas[String(n)] ?? { modo: "campo", fixo: "", campo: "primeiro_nome" };
  const mudar = (n: number, parte: Partial<Linha>) => {
    setLinhas((l) => ({ ...l, [n]: { ...linha(n), ...parte } }));
    setPrevia(null);
  };

  const publico = (): DadosFormDisparo["publico"] =>
    tipo === "turma"
      ? { tipo, turmaId }
      : tipo === "produto"
        ? { tipo, produtoId }
        : { tipo, telefones: numeros.split("\n").map((t) => t.trim()).filter(Boolean) };

  const vars = () =>
    Object.fromEntries(
      variaveis.map((n) => {
        const l = linha(n);
        return [String(n), l.modo === "fixo" ? { fixo: l.fixo } : { campo: l.campo }];
      }),
    );

  const salvar = async () => salvarDisparoAcao({ id: disparo.id, titulo, modeloId, publico: publico(), variaveis: vars(), agendadoPara });

  const rodar = (fn: () => Promise<void>) => executar(fn);

  return (
    <form className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
      <label className="grid gap-1 text-sm">
        Título (só para você se achar)
        <Input value={titulo} maxLength={120} onChange={(e) => setTitulo(e.target.value)} className="max-w-md" />
      </label>

      <label className="grid gap-1 text-sm">
        Modelo (só os aprovados pela Meta)
        <select
          value={modeloId}
          onChange={(e) => {
            setModeloId(e.target.value);
            setLinhas({});
            setPrevia(null);
          }}
          className={SELECT}
        >
          <option value="">Escolha um modelo</option>
          {modelos.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nome} ({m.categoria === "marketing" ? "marketing" : "utilidade"})
            </option>
          ))}
        </select>
      </label>
      {modelo && <p className="bg-muted/50 rounded-md p-3 text-sm whitespace-pre-wrap">{modelo.corpo}</p>}
      {modelos.length === 0 && <p className="text-muted-foreground text-sm">Nenhum modelo aprovado ainda. Veja a aba Modelos.</p>}

      <fieldset className="grid gap-2">
        <legend className="text-sm">Quem recebe</legend>
        <select
          aria-label="Tipo de público"
          value={tipo}
          onChange={(e) => {
            setTipo(e.target.value as typeof tipo);
            setPrevia(null);
          }}
          className={SELECT}
        >
          <option value="turma">Alunos de uma turma</option>
          <option value="produto">Compradores de um produto</option>
          <option value="digitados">Números digitados (teste)</option>
        </select>
        {tipo === "turma" && (
          <select aria-label="Turma" value={turmaId} onChange={(e) => { setTurmaId(e.target.value); setPrevia(null); }} className={SELECT}>
            <option value="">Escolha a turma</option>
            {turmas.map((t) => (
              <option key={t.id} value={t.id}>{t.nome}</option>
            ))}
          </select>
        )}
        {tipo === "produto" && (
          <select aria-label="Produto" value={produtoId} onChange={(e) => { setProdutoId(e.target.value); setPrevia(null); }} className={SELECT}>
            <option value="">Escolha o produto</option>
            {produtos.map((p) => (
              <option key={p.id} value={p.id}>{p.nome}</option>
            ))}
          </select>
        )}
        {tipo === "digitados" && (
          <label className="grid gap-1 text-sm">
            Um número por linha, com DDD (até 20)
            <textarea
              rows={4}
              value={numeros}
              onChange={(e) => { setNumeros(e.target.value); setPrevia(null); }}
              className="border-input bg-background w-full max-w-sm rounded-md border px-3 py-2 text-sm"
            />
          </label>
        )}
      </fieldset>

      {variaveis.length > 0 && (
        <fieldset className="grid gap-3">
          <legend className="text-sm">Variáveis do texto</legend>
          {variaveis.map((n) => {
            const l = linha(n);
            return (
              <div key={n} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-12 font-mono">{`{{${n}}}`}</span>
                <select
                  aria-label={`Origem da variável ${n}`}
                  value={l.modo === "fixo" ? "fixo" : l.campo}
                  onChange={(e) => (e.target.value === "fixo" ? mudar(n, { modo: "fixo" }) : mudar(n, { modo: "campo", campo: e.target.value as CampoVariavel }))}
                  className="border-input bg-background h-9 rounded-md border px-3 text-sm"
                >
                  <option value="fixo">Texto fixo</option>
                  {CAMPOS.map((c) => (
                    <option key={c.valor} value={c.valor}>{c.rotulo}</option>
                  ))}
                </select>
                {l.modo === "fixo" && (
                  <Input aria-label={`Texto fixo da variável ${n}`} value={l.fixo} maxLength={200} onChange={(e) => mudar(n, { fixo: e.target.value })} className="w-64" />
                )}
              </div>
            );
          })}
        </fieldset>
      )}

      <label className="grid gap-1 text-sm">
        Data e hora do envio (horário de São Paulo; só sai entre 8h e 20h)
        <Input type="datetime-local" value={agendadoPara} onChange={(e) => setAgendadoPara(e.target.value)} className="w-64" />
      </label>

      <div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pendente || !modeloId}
          onClick={() =>
            rodar(async () => {
              const r = await previaDisparoAcao({ modeloId, publico: publico() });
              if (r.ok && r.dados) setPrevia(r.dados);
              else avisar(r.mensagem ? r : { ok: false, mensagem: Object.values(r.erros ?? {}).flat().find(Boolean) });
            })
          }
        >
          Ver prévia
        </Button>
      </div>

      {previa && <PreviaDoDisparo previa={previa} />}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          disabled={pendente}
          onClick={() =>
            rodar(async () => {
              const r = await salvar();
              avisar(r.mensagem ? r : { ok: false, mensagem: Object.values(r.erros ?? {}).flat().find(Boolean) });
              if (r.ok) aoConcluir?.();
            })
          }
        >
          Salvar
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={pendente}
          onClick={() => {
            if (!window.confirm("Aprovar este disparo? Ele sai no horário marcado e não dá para editar depois.")) return;
            rodar(async () => {
              const salvo = await salvar();
              if (!salvo.ok || !salvo.dados) {
                avisar(salvo.mensagem ? salvo : { ok: false, mensagem: Object.values(salvo.erros ?? {}).flat().find(Boolean) });
                return;
              }
              const r = await aprovarDisparoAcao(salvo.dados.id);
              avisar(r);
              if (r.ok) aoConcluir?.();
            });
          }}
        >
          Aprovar
        </Button>
        {disparo.id ? (
          <CancelarDisparo id={disparo.id} rotulo="Cancelar disparo" />
        ) : (
          <Button type="button" size="sm" variant="outline" disabled={pendente} onClick={() => aoConcluir?.()}>
            Cancelar
          </Button>
        )}
      </div>
    </form>
  );
}

function PreviaDoDisparo({ previa }: { previa: Previa }) {
  const f = previa.fora;
  const motivos = [
    f.descadastrados > 0 && `${f.descadastrados} descadastrados`,
    f.invalidos > 0 && `${f.invalidos} com telefone inválido`,
    f.repetidos > 0 && `${f.repetidos} repetidos`,
    f.semConsentimento > 0 && `${f.semConsentimento} sem consentimento de marketing`,
  ].filter(Boolean);
  const disponivel = previa.limiteMicroUsd - previa.gastoDoMesMicroUsd - previa.comprometidoMicroUsd;
  return (
    <div className="grid gap-1 rounded-md border p-3 text-sm" aria-live="polite">
      <p className="font-medium">{previa.pessoas} {previa.pessoas === 1 ? "pessoa recebe" : "pessoas recebem"} este disparo</p>
      <p className={motivos.length ? "" : "text-muted-foreground"}>
        {motivos.length ? `Ficam de fora: ${motivos.join(", ")}.` : "Ninguém ficou de fora."}
      </p>
      <p>Custo estimado: {usd(previa.custoEstimadoMicroUsd)}</p>
      <p className="text-muted-foreground">
        Gasto do mês: {usd(previa.gastoDoMesMicroUsd)} de {usd(previa.limiteMicroUsd)}
        {previa.comprometidoMicroUsd > 0 ? `, mais ${usd(previa.comprometidoMicroUsd)} já na fila` : ""}. Saldo: {usd(Math.max(0, disponivel))}.
      </p>
      {previa.custoEstimadoMicroUsd > disponivel && (
        <p role="alert" className="font-medium text-red-700">O custo passa do limite do mês: a aprovação será recusada.</p>
      )}
    </div>
  );
}

/** Botão "Novo disparo": abre o formulário vazio. */
export function NovoDisparo({ modelos, turmas, produtos, sugestao }: { modelos: ModeloOpcao[]; turmas: Opcao[]; produtos: Opcao[]; sugestao: string }) {
  const [aberto, setAberto] = useState(false);
  if (!aberto) {
    return (
      <Button size="sm" onClick={() => setAberto(true)}>
        Novo disparo
      </Button>
    );
  }
  return (
    <div className="w-full rounded-lg border p-4">
      <p className="mb-3 text-sm font-medium">Novo disparo</p>
      <FormDisparo
        disparo={{ titulo: "", modeloId: "", publico: { tipo: "turma", turmaId: "" }, variaveis: {}, agendadoPara: sugestao }}
        modelos={modelos}
        turmas={turmas}
        produtos={produtos}
        aoConcluir={() => setAberto(false)}
      />
    </div>
  );
}

export function CancelarDisparo({ id, rotulo = "Cancelar disparo" }: { id: string; rotulo?: string }) {
  const [pendente, executar] = useTransition();
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={pendente}
      onClick={() => {
        if (!window.confirm("Cancelar este disparo? As mensagens que ainda não saíram não serão enviadas.")) return;
        executar(async () => {
          avisar(await cancelarDisparoAcao(id));
        });
      }}
    >
      {rotulo}
    </Button>
  );
}

export function ReenviarFalhas({ id, falhas }: { id: string; falhas: number }) {
  const [pendente, executar] = useTransition();
  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      disabled={pendente}
      onClick={() => {
        if (
          !window.confirm(
            `Reenviar para ${falhas} ${falhas === 1 ? "pessoa que falhou" : "pessoas que falharam"}?\n\nAlgumas falhas podem ter sido entregues mesmo assim (quando a Meta não confirmou). Reenviar pode duplicar a mensagem para essas pessoas.`,
          )
        )
          return;
        executar(async () => {
          avisar(await reenviarFalhasAcao(id));
        });
      }}
    >
      Reenviar para quem falhou
    </Button>
  );
}
