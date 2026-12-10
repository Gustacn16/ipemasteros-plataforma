"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { ChipSituacao } from "@/componentes/chip-situacao";
import { Button } from "@/componentes/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/componentes/ui/dialog";
import { Input } from "@/componentes/ui/input";
import { formatarDataHora } from "@/lib/datas";
import {
  formatarWhatsapp,
  normalizarWhatsapp,
} from "@/modulos/core/regras/perfil";
import { avisar } from "@/modulos/tarefas/componentes/avisar";
import {
  adicionarTagCrmAcao,
  definirResponsavelCrmAcao,
  detalheContatoCrmAcao,
  moverEtapaCrmAcao,
  removerTagCrmAcao,
  salvarNotaCrmAcao,
} from "../acoes/oficial-crm";
import type { CartaoCrm, TagCartao } from "../oficial/crm";
import {
  ETAPAS_CRM,
  ROTULO_ETAPA_CRM,
  tempoRelativo,
} from "../regras/crm-tela";

export type UsuarioCrm = { id: string; nome: string };
type Detalhe = {
  cartao: CartaoCrm;
  nota: string | null;
  descadastrado: boolean;
  respostas: {
    texto: string;
    recebidaEm: Date;
    campanha: string | null;
    descadastrou: boolean;
  }[];
};

const CLASSE_CAMPO =
  "border-input bg-background focus-visible:ring-ring h-9 w-full min-w-0 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none";

/** Painel lateral de um contato: histórico, etapa, responsável, nota e tags. */
export function PainelContatoCrm({
  contatoId,
  usuarios,
  tagsExistentes,
  agora,
  aoFechar,
}: {
  contatoId: string | null;
  usuarios: UsuarioCrm[];
  tagsExistentes: TagCartao[];
  agora: Date;
  aoFechar: () => void;
}) {
  return (
    <Dialog
      open={contatoId !== null}
      onOpenChange={(aberto) => !aberto && aoFechar()}
    >
      <DialogContent className="top-0 right-0 left-auto h-dvh max-w-full translate-x-0 translate-y-0 content-start overflow-y-auto rounded-none sm:max-w-md">
        {contatoId ? (
          <ConteudoPainel
            key={contatoId}
            contatoId={contatoId}
            usuarios={usuarios}
            tagsExistentes={tagsExistentes}
            agora={agora}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ConteudoPainel({
  contatoId,
  usuarios,
  tagsExistentes,
  agora,
}: {
  contatoId: string;
  usuarios: UsuarioCrm[];
  tagsExistentes: TagCartao[];
  agora: Date;
}) {
  const router = useRouter();
  const [detalhe, setDetalhe] = useState<Detalhe | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  const [novaTag, setNovaTag] = useState("");
  const [pendente, iniciar] = useTransition();

  const carregar = useCallback(async () => {
    const r = await detalheContatoCrmAcao(contatoId);
    if (r.ok && r.dados) {
      setDetalhe(r.dados);
      setErro(null);
      return r.dados;
    }
    setErro(r.mensagem ?? "Não foi possível abrir este contato.");
    return null;
  }, [contatoId]);

  useEffect(() => {
    let ativo = true;
    void detalheContatoCrmAcao(contatoId).then((r) => {
      if (!ativo) return;
      if (r.ok && r.dados) {
        setDetalhe(r.dados);
        setNota(r.dados.nota ?? "");
      } else setErro(r.mensagem ?? "Não foi possível abrir este contato.");
    });
    return () => {
      ativo = false;
    };
  }, [contatoId]);

  /** Roda a ação, avisa o resultado, recarrega o painel e o quadro. */
  function executar(
    acao: () => Promise<{ ok: boolean; mensagem?: string }>,
    aoTerminar?: () => void,
  ) {
    iniciar(async () => {
      const r = await acao();
      if (avisar(r)) {
        await carregar();
        aoTerminar?.();
      }
      router.refresh();
    });
  }

  if (erro)
    return (
      <DialogHeader>
        <DialogTitle>Contato</DialogTitle>
        <DialogDescription role="alert">{erro}</DialogDescription>
      </DialogHeader>
    );
  if (!detalhe)
    return (
      <DialogHeader>
        <DialogTitle>Carregando…</DialogTitle>
        <DialogDescription>Buscando o histórico do contato.</DialogDescription>
      </DialogHeader>
    );

  const { cartao } = detalhe;
  const idsDasTags = new Set(cartao.tags.map((t) => t.id));
  const sugestoes = tagsExistentes.filter((t) => !idsDasTags.has(t.id));

  return (
    <>
      <DialogHeader>
        <DialogTitle>{cartao.nome}</DialogTitle>
        <DialogDescription>
          {formatarWhatsapp(normalizarWhatsapp(cartao.telefone))}
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-4">
        {detalhe.descadastrado && (
          <p
            role="status"
            className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-900"
          >
            Esta pessoa saiu da lista e não recebe mais disparos.
          </p>
        )}
        <label className="grid gap-1.5 text-sm font-medium">
          Etapa
          <select
            className={CLASSE_CAMPO}
            value={cartao.etapa}
            disabled={pendente}
            onChange={(e) => {
              if (
                e.target.value === "saiu" &&
                !window.confirm(
                  "Mover para \"Saiu\" também remove esta pessoa dos próximos disparos. Continuar?",
                )
              )
                return;
              executar(() => moverEtapaCrmAcao(contatoId, e.target.value));
            }}
          >
            {ETAPAS_CRM.map((e) => (
              <option key={e} value={e}>
                {ROTULO_ETAPA_CRM[e]}
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-1.5 text-sm font-medium">
          Responsável
          <select
            className={CLASSE_CAMPO}
            value={cartao.responsavel?.id ?? ""}
            disabled={pendente}
            onChange={(e) =>
              executar(() =>
                definirResponsavelCrmAcao(contatoId, e.target.value || null),
              )
            }
          >
            <option value="">Ninguém</option>
            {cartao.responsavel &&
              !usuarios.some((u) => u.id === cartao.responsavel!.id) && (
                <option value={cartao.responsavel.id}>
                  {cartao.responsavel.nome} (inativo)
                </option>
              )}
            {usuarios.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nome}
              </option>
            ))}
          </select>
        </label>

        <div className="grid gap-1.5">
          <span className="text-sm font-medium">Tags</span>
          <div className="flex flex-wrap gap-1.5">
            {cartao.tags.length === 0 && (
              <span className="text-muted-foreground text-xs">
                Nenhuma tag.
              </span>
            )}
            {cartao.tags.map((t) => (
              <span
                key={t.id}
                className="inline-flex max-w-full items-center gap-0.5"
              >
                <ChipSituacao cor={t.cor} tamanho="sm">
                  {t.nome}
                </ChipSituacao>
                <button
                  type="button"
                  aria-label={`Tirar a tag ${t.nome}`}
                  disabled={pendente}
                  className="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded px-1 text-sm focus-visible:ring-2 focus-visible:outline-none"
                  onClick={() =>
                    executar(() => removerTagCrmAcao(contatoId, t.id))
                  }
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const nome = novaTag.trim();
              if (!nome) return;
              executar(
                () => adicionarTagCrmAcao(contatoId, nome),
                () => setNovaTag(""),
              );
            }}
          >
            <Input
              value={novaTag}
              onChange={(e) => setNovaTag(e.target.value)}
              maxLength={30}
              list="tags-crm"
              placeholder="Nova tag ou uma existente"
              aria-label="Nome da tag"
            />
            <datalist id="tags-crm">
              {sugestoes.map((t) => (
                <option key={t.id} value={t.nome} />
              ))}
            </datalist>
            <Button
              type="submit"
              variant="outline"
              disabled={pendente || !novaTag.trim()}
            >
              Adicionar
            </Button>
          </form>
        </div>

        <div className="grid gap-1.5">
          <label htmlFor="nota-crm" className="text-sm font-medium">
            Nota
          </label>
          <textarea
            id="nota-crm"
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            maxLength={1000}
            rows={4}
            placeholder="Anote o que combinou com essa pessoa."
            className="border-input bg-background focus-visible:ring-ring w-full min-w-0 rounded-md border px-2 py-1.5 text-sm focus-visible:ring-2 focus-visible:outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground text-xs tabular-nums">
              {nota.length}/1000
            </span>
            <Button
              type="button"
              size="sm"
              disabled={pendente || nota.trim() === (detalhe.nota ?? "")}
              onClick={() => executar(() => salvarNotaCrmAcao(contatoId, nota))}
            >
              Salvar nota
            </Button>
          </div>
        </div>

        <div className="grid gap-2">
          <h3 className="text-sm font-medium">
            Respostas ({detalhe.respostas.length})
          </h3>
          <ul className="grid gap-2">
            {detalhe.respostas.map((r, i) => (
              <li key={i} className="bg-muted/40 rounded-lg border p-2 text-sm">
                <p className="break-words whitespace-pre-wrap">{r.texto}</p>
                <p className="text-muted-foreground mt-1 text-xs">
                  {formatarDataHora(r.recebidaEm)} (
                  {tempoRelativo(r.recebidaEm, agora)})
                  {r.campanha ? ` · ${r.campanha}` : ""}
                  {r.descadastrou ? " · pediu para sair" : ""}
                </p>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground text-xs">
            Para responder, use o aplicativo da Meta.
          </p>
        </div>
      </div>
    </>
  );
}
