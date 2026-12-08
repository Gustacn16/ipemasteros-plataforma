"use client";

import type { Editor } from "@tiptap/react";
import { BoldIcon, ItalicIcon, StrikethroughIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { BLOCOS } from "./blocos";

function Botao({ rotulo, ativo, onClick, children }: { rotulo: string; ativo?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={rotulo}
      aria-label={rotulo}
      aria-pressed={ativo}
      // mouseDown para não tirar o foco do texto antes do comando.
      onMouseDown={(e) => {
        e.preventDefault();
        onClick();
      }}
      className={cn(
        "text-muted-foreground hover:bg-muted hover:text-foreground grid h-8 min-w-8 place-items-center rounded-md px-1.5 text-xs font-medium",
        ativo && "bg-accent text-accent-foreground",
      )}
    >
      {children}
    </button>
  );
}

const MARCAS = [
  { id: "bold", rotulo: "Negrito", Icone: BoldIcon, executar: (e: Editor) => e.chain().focus().toggleBold().run() },
  { id: "italic", rotulo: "Itálico", Icone: ItalicIcon, executar: (e: Editor) => e.chain().focus().toggleItalic().run() },
  { id: "strike", rotulo: "Riscado", Icone: StrikethroughIcon, executar: (e: Editor) => e.chain().focus().toggleStrike().run() },
];

/** Barra fixa acima do texto; com o cursor numa tabela, mostra também os comandos da tabela. */
export function BarraEditor({ editor }: { editor: Editor }) {
  const naTabela = editor.isActive("table");
  const tabela = [
    { rotulo: "+ Linha", executar: () => editor.chain().focus().addRowAfter().run() },
    { rotulo: "+ Coluna", executar: () => editor.chain().focus().addColumnAfter().run() },
    { rotulo: "− Linha", executar: () => editor.chain().focus().deleteRow().run() },
    { rotulo: "− Coluna", executar: () => editor.chain().focus().deleteColumn().run() },
    { rotulo: "Remover tabela", executar: () => editor.chain().focus().deleteTable().run() },
  ];
  return (
    <div
      role="toolbar"
      aria-label="Formatação"
      className="bg-background/95 sticky top-0 z-10 flex flex-wrap items-center gap-0.5 border-b py-1.5 backdrop-blur"
    >
      {BLOCOS.filter((b) => b.id !== "texto").map((b) => (
        <Botao key={b.id} rotulo={b.titulo} ativo={b.ativo?.(editor)} onClick={() => b.executar(editor)}>
          <b.Icone className="size-4" aria-hidden />
        </Botao>
      ))}
      <span className="bg-border mx-1 h-5 w-px" aria-hidden />
      {MARCAS.map((m) => (
        <Botao key={m.id} rotulo={m.rotulo} ativo={editor.isActive(m.id)} onClick={() => m.executar(editor)}>
          <m.Icone className="size-4" aria-hidden />
        </Botao>
      ))}
      {naTabela && (
        <>
          <span className="bg-border mx-1 h-5 w-px" aria-hidden />
          {tabela.map((t) => (
            <Botao key={t.rotulo} rotulo={t.rotulo} onClick={t.executar}>
              {t.rotulo}
            </Botao>
          ))}
        </>
      )}
    </div>
  );
}
