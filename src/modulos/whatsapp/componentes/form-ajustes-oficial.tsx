"use client";

import { useState, useTransition } from "react";
import { Button } from "@/componentes/ui/button";
import { Input } from "@/componentes/ui/input";
import { avisar } from "@/modulos/tarefas/componentes/avisar";
import { ligarWebhookAcao, salvarAjustesOficialAcao } from "../acoes/oficial-ajustes";

const texto = (n: number) => String(n).replace(".", ",");

/** Preços por mensagem e limite do mês (em US$). */
export function FormAjustesOficial({ utilidadeUsd, marketingUsd, limiteUsd }: { utilidadeUsd: number; marketingUsd: number; limiteUsd: number }) {
  const [utilidade, setUtilidade] = useState(texto(utilidadeUsd));
  const [marketing, setMarketing] = useState(texto(marketingUsd));
  const [limite, setLimite] = useState(texto(limiteUsd));
  const [pendente, executar] = useTransition();
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        executar(async () => {
          const r = await salvarAjustesOficialAcao({ precoUtilidadeUsd: utilidade, precoMarketingUsd: marketing, limiteUsd: limite });
          avisar(r.mensagem ? r : { ok: false, mensagem: Object.values(r.erros ?? {}).flat().find(Boolean) });
        });
      }}
    >
      <label className="grid gap-1 text-sm">
        Preço de utilidade (US$)
        <Input inputMode="decimal" value={utilidade} onChange={(e) => setUtilidade(e.target.value)} className="w-32" />
      </label>
      <label className="grid gap-1 text-sm">
        Preço de marketing (US$)
        <Input inputMode="decimal" value={marketing} onChange={(e) => setMarketing(e.target.value)} className="w-32" />
      </label>
      <label className="grid gap-1 text-sm">
        Limite do mês (US$)
        <Input inputMode="decimal" value={limite} onChange={(e) => setLimite(e.target.value)} className="w-32" />
      </label>
      <Button type="submit" size="sm" disabled={pendente || !utilidade.trim() || !marketing.trim() || !limite.trim()}>
        Salvar
      </Button>
    </form>
  );
}

export function LigarAvisosMeta({ desabilitado }: { desabilitado: boolean }) {
  const [pendente, executar] = useTransition();
  return (
    <Button type="button" size="sm" variant="secondary" disabled={pendente || desabilitado} onClick={() =>
        executar(async () => {
          avisar(await ligarWebhookAcao());
        })
      }>
      Ligar avisos da Meta
    </Button>
  );
}
