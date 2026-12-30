"use client";

import { useActionState, useEffect, useTransition } from "react";
import { Campo } from "@/componentes/campo";
import { Button } from "@/componentes/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/componentes/ui/dialog";
import { avisar } from "@/modulos/tarefas/componentes/avisar";
import { excluirDataAcao, salvarDataAcao } from "../acoes/cirurgias";
import type { DataNaTela } from "../servicos/cirurgias";

/** Criar ou editar uma data de cirurgia. */
export function FormularioData({ data, fechar }: { data: DataNaTela | null; fechar: () => void }) {
  const [estado, executar, salvando] = useActionState(salvarDataAcao, { ok: false });
  const [excluindo, iniciar] = useTransition();
  useEffect(() => {
    if (!estado.ok) return;
    avisar(estado);
    fechar();
  }, [estado, fechar]);
  return (
    <Dialog open onOpenChange={(abrir) => !abrir && fechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{data ? "Editar data" : "Nova data de cirurgia"}</DialogTitle>
          <DialogDescription>Quantos pacientes podem operar nesse dia e com qual turma.</DialogDescription>
        </DialogHeader>
        <form action={executar} className="grid gap-4">
          {data && <input type="hidden" name="id" value={data.id} />}
          {!estado.ok && estado.mensagem && <p className="text-destructive text-sm">{estado.mensagem}</p>}
          <Campo rotulo="Dia" name="dia" type="date" defaultValue={data?.dia} erros={estado.erros?.dia} required />
          <Campo rotulo="Turma" name="descricao" placeholder="Ex.: Turma 4" maxLength={80} defaultValue={data?.descricao} erros={estado.erros?.descricao} required />
          <Campo rotulo="Vagas" name="vagas" type="number" min={1} max={20} defaultValue={data?.vagas ?? 2} erros={estado.erros?.vagas} required />
          <div className="flex justify-between gap-2">
            {data ? (
              <Button
                type="button"
                variant="destructive"
                disabled={excluindo}
                onClick={() =>
                  confirm("Excluir esta data?") &&
                  iniciar(async () => {
                    if (avisar(await excluirDataAcao(data.id))) fechar();
                  })
                }
              >
                Excluir
              </Button>
            ) : (
              <span />
            )}
            <Button type="submit" disabled={salvando}>
              {salvando ? "Salvando…" : "Salvar"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
