"use client";

import { CameraIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useTransition } from "react";
import { Button } from "@/componentes/ui/button";
import { prepararFoto } from "@/modulos/core/componentes/campo-foto";
import { avisar } from "@/modulos/tarefas/componentes/avisar";
import { salvarFotoProfessorAcao } from "../acoes/academico";

/** Botão que reduz a foto no navegador e a salva na hora. */
export function TrocarFotoProfessor({ id, temFoto }: { id: string; temFoto: boolean }) {
  const campo = useId();
  const router = useRouter();
  const [salvando, iniciar] = useTransition();

  function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    iniciar(async () => {
      let pronta: File;
      try {
        pronta = await prepararFoto(arquivo);
      } catch {
        avisar({ ok: false, mensagem: "Não consegui abrir esta imagem. Use uma foto em JPG ou PNG." });
        return;
      }
      const dados = new FormData();
      dados.set("foto", pronta);
      if (avisar(await salvarFotoProfessorAcao(id, dados))) router.refresh();
    });
  }

  return (
    <>
      <input id={campo} type="file" accept="image/jpeg,image/png,image/webp,image/heic" className="sr-only" onChange={escolher} disabled={salvando} />
      <Button type="button" variant="outline" size="sm" asChild disabled={salvando}>
        <label htmlFor={campo} className="cursor-pointer">
          <CameraIcon /> {salvando ? "Salvando…" : temFoto ? "Trocar foto" : "Adicionar foto"}
        </label>
      </Button>
    </>
  );
}
