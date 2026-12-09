"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/componentes/ui/button";
import { Input } from "@/componentes/ui/input";
import { avisar } from "@/modulos/tarefas/componentes/avisar";
import { enviarModeloAcao, salvarModeloAcao, sincronizarModelosAcao } from "../acoes/oficial-modelos";
import { variaveisDoTexto, type BotaoModelo } from "../oficial/regras";
import { PreviaModelo } from "./previa-modelo";

export type DadosFormModelo = {
  id?: string;
  nome: string;
  categoria: "utilidade" | "marketing";
  cabecalho: "nenhum" | "texto" | "imagem" | "video";
  cabecalhoTexto: string | null;
  midiaId: string | null;
  midiaNome: string | null;
  corpo: string;
  exemplos: string[];
  rodape: string | null;
  botoes: BotaoModelo[];
  /** Nome travado: o modelo já foi enviado para a Meta. */
  nomeTravado?: boolean;
};

const VAZIO: DadosFormModelo = {
  nome: "", categoria: "utilidade", cabecalho: "nenhum", cabecalhoTexto: null, midiaId: null, midiaNome: null,
  corpo: "", exemplos: [], rodape: null, botoes: [],
};

const campo = "border-input bg-background w-full rounded-md border px-3 py-2 text-sm";

/** Formulário de um modelo, com a prévia ao lado. */
export function FormModelo({ modelo, aoConcluir }: { modelo: DadosFormModelo; aoConcluir?: () => void }) {
  const router = useRouter();
  const [pendente, executar] = useTransition();
  const [d, setD] = useState<DadosFormModelo>(modelo);
  const [enviando, setEnviando] = useState(false);
  const atualizar = (p: Partial<DadosFormModelo>) => setD((x) => ({ ...x, ...p }));
  const variaveis = variaveisDoTexto(d.corpo);

  async function subir(arquivo: File) {
    setEnviando(true);
    try {
      const corpo = new FormData();
      corpo.set("arquivo", arquivo);
      const r = await fetch("/api/whatsapp-oficial/midia", { method: "POST", body: corpo });
      const json = (await r.json().catch(() => ({}))) as { id?: string; nome?: string; erro?: string };
      if (!r.ok || !json.id || !json.nome) {
        avisar({ ok: false, mensagem: json.erro ?? "Não foi possível enviar o arquivo." });
        return;
      }
      atualizar({ midiaId: json.id, midiaNome: json.nome });
    } catch {
      avisar({ ok: false, mensagem: "Não foi possível enviar o arquivo." });
    } finally {
      setEnviando(false);
    }
  }

  function dadosParaSalvar() {
    return {
      id: d.id,
      nome: d.nome,
      categoria: d.categoria,
      cabecalho: d.cabecalho,
      cabecalhoTexto: d.cabecalho === "texto" ? d.cabecalhoTexto : null,
      midiaId: d.cabecalho === "imagem" || d.cabecalho === "video" ? d.midiaId : null,
      corpo: d.corpo,
      exemplos: variaveis.map((_, i) => d.exemplos[i] ?? ""),
      rodape: d.rodape,
      botoes: d.botoes,
    };
  }

  function salvar(enviar: boolean) {
    if (enviar && !window.confirm("Enviar para aprovação da Meta? Depois de enviado, o modelo não pode mais ser editado até a resposta.")) return;
    executar(async () => {
      const salvo = await salvarModeloAcao(dadosParaSalvar());
      const erro = salvo.erros ? Object.values(salvo.erros).flat().find(Boolean) : undefined;
      if (!salvo.ok) return void avisar({ ok: false, mensagem: salvo.mensagem ?? erro });
      if (salvo.dados?.id && !d.id) atualizar({ id: salvo.dados.id });
      if (!enviar) {
        avisar(salvo);
        router.refresh();
        return aoConcluir?.();
      }
      const id = salvo.dados?.id;
      if (!id) return void avisar({ ok: false, mensagem: "Não foi possível enviar o modelo." });
      const r = await enviarModeloAcao(id);
      avisar(r);
      router.refresh();
      if (r.ok) aoConcluir?.();
    });
  }

  const usaMidia = d.cabecalho === "imagem" || d.cabecalho === "video";
  return (
    <div className="grid gap-4 md:grid-cols-[1fr_20rem]">
      <div className="grid gap-3">
        <label className="grid gap-1 text-sm">
          Nome (letras minúsculas, números e _)
          <Input value={d.nome} disabled={d.nomeTravado} onChange={(e) => atualizar({ nome: e.target.value.toLowerCase() })} maxLength={512} />
        </label>
        <label className="grid gap-1 text-sm">
          Categoria
          <select className={campo} value={d.categoria} onChange={(e) => atualizar({ categoria: e.target.value as DadosFormModelo["categoria"] })}>
            <option value="utilidade">Utilidade</option>
            <option value="marketing">Marketing</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          Cabeçalho
          <select
            className={campo}
            value={d.cabecalho}
            onChange={(e) => atualizar({ cabecalho: e.target.value as DadosFormModelo["cabecalho"], midiaId: null, midiaNome: null })}
          >
            <option value="nenhum">Nenhum</option>
            <option value="texto">Texto</option>
            <option value="imagem">Imagem</option>
            <option value="video">Vídeo</option>
          </select>
        </label>
        {d.cabecalho === "texto" && (
          <label className="grid gap-1 text-sm">
            Texto do cabeçalho (sem variáveis, até 60 caracteres)
            <Input value={d.cabecalhoTexto ?? ""} maxLength={60} onChange={(e) => atualizar({ cabecalhoTexto: e.target.value })} />
          </label>
        )}
        {usaMidia && (
          <label className="grid gap-1 text-sm">
            {d.cabecalho === "imagem" ? "Imagem de exemplo (JPEG ou PNG, até 5 MB)" : "Vídeo de exemplo (MP4, até 15 MB)"}
            <input
              type="file"
              accept={d.cabecalho === "imagem" ? "image/jpeg,image/png" : "video/mp4"}
              disabled={enviando}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void subir(f);
              }}
            />
            {enviando && <span className="text-muted-foreground text-xs">Enviando…</span>}
            {d.midiaId && !enviando && <span className="text-xs text-green-700">Arquivo enviado.</span>}
          </label>
        )}
        <label className="grid gap-1 text-sm">
          Texto da mensagem (use {"{{1}}"}, {"{{2}}"}… para variáveis)
          <textarea rows={6} maxLength={1024} className={campo} value={d.corpo} onChange={(e) => atualizar({ corpo: e.target.value })} />
        </label>
        {variaveis.map((n, i) => (
          <label key={n} className="grid gap-1 text-sm">
            Exemplo de {`{{${n}}}`}
            <Input
              value={d.exemplos[i] ?? ""}
              maxLength={200}
              onChange={(e) => {
                const novo = variaveis.map((_, j) => d.exemplos[j] ?? "");
                novo[i] = e.target.value;
                atualizar({ exemplos: novo });
              }}
            />
          </label>
        ))}
        <label className="grid gap-1 text-sm">
          Rodapé (opcional, até 60 caracteres)
          <Input value={d.rodape ?? ""} maxLength={60} onChange={(e) => atualizar({ rodape: e.target.value || null })} />
        </label>
        <fieldset className="grid gap-2">
          <legend className="text-sm">Botões (até 3, todos do mesmo tipo)</legend>
          {d.botoes.map((b, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <select
                className={`${campo} w-36`}
                value={b.tipo}
                aria-label="Tipo do botão"
                onChange={(e) => atualizar({ botoes: d.botoes.map((x, j) => (j === i ? { ...x, tipo: e.target.value as BotaoModelo["tipo"] } : x)) })}
              >
                <option value="resposta">Resposta</option>
                <option value="url">Link</option>
              </select>
              <Input
                className="w-44"
                placeholder="Texto"
                aria-label="Texto do botão"
                maxLength={25}
                value={b.texto}
                onChange={(e) => atualizar({ botoes: d.botoes.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)) })}
              />
              {b.tipo === "url" && (
                <Input
                  className="w-56"
                  placeholder="https://"
                  aria-label="Link do botão"
                  value={b.url ?? ""}
                  onChange={(e) => atualizar({ botoes: d.botoes.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })}
                />
              )}
              <Button type="button" size="sm" variant="ghost" onClick={() => atualizar({ botoes: d.botoes.filter((_, j) => j !== i) })}>
                Remover
              </Button>
            </div>
          ))}
          {d.botoes.length < 3 && (
            <div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => atualizar({ botoes: [...d.botoes, { tipo: d.botoes[0]?.tipo ?? "resposta", texto: "" }] })}
              >
                Adicionar botão
              </Button>
            </div>
          )}
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={pendente || enviando} onClick={() => salvar(false)}>
            Salvar rascunho
          </Button>
          <Button type="button" size="sm" variant="secondary" disabled={pendente || enviando} onClick={() => salvar(true)}>
            Enviar para aprovação
          </Button>
        </div>
      </div>
      <PreviaModelo dados={d} />
    </div>
  );
}

/** Botão "Novo modelo": abre o formulário vazio. */
export function NovoModelo() {
  const [aberto, setAberto] = useState(false);
  if (!aberto) {
    return (
      <Button size="sm" onClick={() => setAberto(true)}>
        Novo modelo
      </Button>
    );
  }
  return (
    <div className="w-full rounded-lg border p-4">
      <p className="mb-3 text-sm font-medium">Novo modelo</p>
      <FormModelo modelo={VAZIO} aoConcluir={() => setAberto(false)} />
      <Button size="sm" variant="ghost" className="mt-2" onClick={() => setAberto(false)}>
        Fechar
      </Button>
    </div>
  );
}

export function SincronizarModelos({ desabilitado }: { desabilitado: boolean }) {
  const router = useRouter();
  const [pendente, executar] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pendente || desabilitado}
      onClick={() =>
        executar(async () => {
          avisar(await sincronizarModelosAcao());
          router.refresh();
        })
      }
    >
      Sincronizar com a Meta
    </Button>
  );
}
