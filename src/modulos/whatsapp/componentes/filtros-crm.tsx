"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ChipSituacao } from "@/componentes/chip-situacao";
import { Button } from "@/componentes/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/componentes/ui/dialog";
import { Input } from "@/componentes/ui/input";
import { avisar } from "@/modulos/tarefas/componentes/avisar";
import { apagarTagCrmAcao, renomearTagCrmAcao } from "../acoes/oficial-crm";
import type { TagCartao } from "../oficial/crm";
import type { UsuarioCrm } from "./painel-contato-crm";

export type ValoresFiltroCrm = {
  campanha: string;
  tag: string;
  responsavel: string;
  busca: string;
  desde: string;
};

const CLASSE_CAMPO =
  "border-input bg-background focus-visible:ring-ring h-8 min-w-0 rounded-md border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none";

/** Filtros do quadro: formulário GET, o endereço guarda a escolha. */
export function FiltrosCrm({
  valores,
  campanhas,
  tags,
  usuarios,
  responsavelAusente = null,
}: {
  valores: ValoresFiltroCrm;
  campanhas: { id: string; titulo: string }[];
  tags: TagCartao[];
  usuarios: UsuarioCrm[];
  /** Id do filtro que não está entre as pessoas ativas (inativa ou desconhecida). */
  responsavelAusente?: string | null;
}) {
  const temFiltro = Object.values(valores).some(Boolean);
  return (
    <form
      key={new URLSearchParams(valores).toString()}
      action="/whatsapp/crm"
      className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-xs font-medium">
        Buscar
        <Input
          name="busca"
          defaultValue={valores.busca}
          placeholder="Nome ou telefone"
          maxLength={100}
          className="h-8 w-44"
        />
      </label>
      <label className="grid gap-1 text-xs font-medium">
        Campanha
        <select
          name="campanha"
          defaultValue={valores.campanha}
          className={`${CLASSE_CAMPO} max-w-48`}
        >
          <option value="">Todas</option>
          {campanhas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.titulo}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-xs font-medium">
        Tag
        <select name="tag" defaultValue={valores.tag} className={CLASSE_CAMPO}>
          <option value="">Todas</option>
          {tags.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nome}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-xs font-medium">
        Responsável
        <select
          name="responsavel"
          defaultValue={valores.responsavel}
          className={CLASSE_CAMPO}
        >
          <option value="">Todos</option>
          {responsavelAusente && (
            <option value={responsavelAusente}>(inativo)</option>
          )}
          {usuarios.map((u) => (
            <option key={u.id} value={u.id}>
              {u.nome}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-xs font-medium">
        Respondeu desde
        <input
          type="date"
          name="desde"
          defaultValue={valores.desde}
          className={CLASSE_CAMPO}
        />
      </label>
      <Button type="submit" size="sm">
        Filtrar
      </Button>
      {temFiltro && (
        <Link
          href="/whatsapp/crm"
          className="text-muted-foreground hover:text-foreground py-1.5 text-xs underline"
        >
          Limpar filtros
        </Link>
      )}
      <DialogoTagsCrm tags={tags} />
    </form>
  );
}

/** Renomear e apagar tags. */
export function DialogoTagsCrm({ tags }: { tags: TagCartao[] }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          Tags
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tags</DialogTitle>
          <DialogDescription>
            Renomeie ou apague tags. Apagar tira a tag de todos os cartões. Para
            criar uma, abra um cartão e adicione.
          </DialogDescription>
        </DialogHeader>
        {tags.length === 0 ? (
          <p className="text-muted-foreground text-sm">Ainda não há tags.</p>
        ) : (
          <ul className="grid max-h-80 gap-2 overflow-y-auto">
            {tags.map((t) => (
              <LinhaTag key={`${t.id}-${t.nome}`} tag={t} />
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

function LinhaTag({ tag }: { tag: TagCartao }) {
  const router = useRouter();
  const [nome, setNome] = useState(tag.nome);
  const [confirmando, setConfirmando] = useState(false);
  const [pendente, iniciar] = useTransition();

  return (
    <li className="grid gap-1.5 rounded-lg border p-2">
      <div className="flex items-center gap-2">
        <ChipSituacao cor={tag.cor} tamanho="sm">
          {tag.nome}
        </ChipSituacao>
      </div>
      <div className="flex gap-2">
        <Input
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          maxLength={30}
          aria-label={`Novo nome da tag ${tag.nome}`}
        />
        <Button
          type="button"
          variant="outline"
          disabled={pendente || !nome.trim() || nome.trim() === tag.nome}
          onClick={() =>
            iniciar(async () => {
              if (avisar(await renomearTagCrmAcao(tag.id, nome)))
                router.refresh();
            })
          }
        >
          Renomear
        </Button>
        {confirmando ? (
          <Button
            type="button"
            variant="destructive"
            disabled={pendente}
            onClick={() =>
              iniciar(async () => {
                if (avisar(await apagarTagCrmAcao(tag.id))) router.refresh();
                setConfirmando(false);
              })
            }
          >
            Apagar mesmo
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            onClick={() => setConfirmando(true)}
          >
            Apagar
          </Button>
        )}
        {confirmando && (
          <Button
            type="button"
            variant="ghost"
            disabled={pendente}
            onClick={() => setConfirmando(false)}
          >
            Cancelar
          </Button>
        )}
      </div>
    </li>
  );
}
