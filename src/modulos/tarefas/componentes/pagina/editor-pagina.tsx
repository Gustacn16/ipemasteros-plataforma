"use client";

import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, AlertDescription } from "@/componentes/ui/alert";
import { cn } from "@/lib/utils";
import { salvarPaginaAcao } from "../../acoes/paginas";
import { ERRO_CONFLITO_PAGINA, conteudoParaEnvio, linkPermitido } from "../../regras/pagina";
import { BarraEditor } from "./barra-editor";
import { MenuBarra, criarMenuBarra, type EstadoMenu } from "./menu-barra";

const ESPERA_SALVAR = 1500;
const ESPERA_NOVA_TENTATIVA = 5000;

type Situacao = "salvo" | "pendente" | "salvando" | "erro" | "recusado" | "conflito";
const ROTULO_SITUACAO: Record<Situacao, string> = {
  salvo: "Salvo",
  pendente: "Alterações não salvas",
  salvando: "Salvando…",
  erro: "Não salvo, tentando de novo",
  recusado: "Não salvo",
  conflito: "Não salvo",
};

type Props = {
  pagina: { id: string; titulo: string; conteudo: unknown; versao: number };
  podeEditar: boolean;
};

/** Título e texto da página, com salvamento automático e trava de versão (spec, seção "Salvar e conflito"). */
export function EditorPagina({ pagina, podeEditar }: Props) {
  const [titulo, setTitulo] = useState(pagina.titulo === "Sem título" ? "" : pagina.titulo);
  const [situacao, setSituacao] = useState<Situacao>("salvo");
  const [aviso, setAviso] = useState<string | null>(null);
  const [menu, setMenu] = useState<EstadoMenu | null>(null);
  const menuRef = useRef<EstadoMenu | null>(null);
  const versao = useRef(pagina.versao);
  const tituloRef = useRef(titulo);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const salvando = useRef(false);
  const sujo = useRef(false);
  const travado = useRef(false);

  const definirMenu = useCallback((m: EstadoMenu | null) => {
    menuRef.current = m;
    setMenu(m);
  }, []);
  const menuBarra = useMemo(() => criarMenuBarra(definirMenu, () => menuRef.current), [definirMenu]);

  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    editable: podeEditar,
    content: (pagina.conteudo as JSONContent | null) ?? "",
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: true, defaultProtocol: "https", isAllowedUri: (url) => linkPermitido(url) } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      TableKit.configure({ table: { resizable: false } }),
      Placeholder.configure({ placeholder: "Digite / para inserir um bloco…" }),
      menuBarra,
    ],
    editorProps: { attributes: { class: "pagina-conteudo min-h-[50vh] py-4 outline-none", "aria-label": "Texto da página" } },
    onUpdate: () => agendar(ESPERA_SALVAR),
  });

  const salvar = useCallback(async () => {
    if (travado.current) return;
    // Editor ainda carregando (ex.: título digitado logo ao abrir): tenta daqui a pouco.
    if (!editor) return agendar(ESPERA_SALVAR);
    if (salvando.current) {
      sujo.current = true;
      return;
    }
    salvando.current = true;
    sujo.current = false;
    setSituacao("salvando");
    const r = await salvarPaginaAcao({ paginaId: pagina.id, versao: versao.current, titulo: tituloRef.current, conteudo: conteudoParaEnvio(editor.getJSON()) }).catch(
      () => ({ ok: false as const, mensagem: undefined, dados: undefined }),
    );
    salvando.current = false;
    if (r.ok && r.dados) {
      versao.current = r.dados.versao;
      setAviso(null);
      if (sujo.current) agendar(0);
      else setSituacao("salvo");
      return;
    }
    if (r.mensagem === ERRO_CONFLITO_PAGINA) {
      travado.current = true;
      setSituacao("conflito");
      setAviso(ERRO_CONFLITO_PAGINA);
      return;
    }
    // Recusa do servidor (ex.: página grande demais) aparece e espera a próxima edição; falha de rede tenta de novo.
    if (r.mensagem) {
      setAviso(r.mensagem);
      setSituacao("recusado");
      return;
    }
    // agendar() marca "pendente"; o "erro" vem depois para continuar visível até a nova tentativa.
    agendar(ESPERA_NOVA_TENTATIVA);
    setSituacao("erro");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, pagina.id]);

  const salvarRef = useRef(salvar);
  useEffect(() => {
    salvarRef.current = salvar;
  }, [salvar]);

  function agendar(ms: number) {
    if (!podeEditar || travado.current) return;
    setSituacao((s) => (s === "salvando" ? s : "pendente"));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      void salvarRef.current();
    }, ms);
  }

  // Ao sair com algo por salvar: avisa o navegador e tenta gravar na saída da rota.
  useEffect(() => {
    const antesDeSair = (e: BeforeUnloadEvent) => {
      if (timer.current || salvando.current || sujo.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", antesDeSair);
    return () => {
      window.removeEventListener("beforeunload", antesDeSair);
      if (timer.current) {
        clearTimeout(timer.current);
        void salvarRef.current();
      }
    };
  }, []);

  return (
    <div className="grid min-w-0 content-start gap-2">
      <div className="flex items-start justify-between gap-3">
        <input
          value={titulo}
          onChange={(e) => {
            setTitulo(e.target.value);
            tituloRef.current = e.target.value;
            agendar(ESPERA_SALVAR);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              editor?.commands.focus("start");
            }
          }}
          readOnly={!podeEditar}
          maxLength={120}
          placeholder="Sem título"
          aria-label="Título da página"
          className="text-foreground placeholder:text-muted-foreground/60 min-w-0 flex-1 bg-transparent text-3xl font-semibold tracking-tight outline-none"
        />
        {podeEditar && (
          <span
            role="status"
            className={cn(
              "text-muted-foreground mt-3 shrink-0 text-xs",
              (situacao === "erro" || situacao === "recusado" || situacao === "conflito") && "text-destructive",
            )}
          >
            {ROTULO_SITUACAO[situacao]}
          </span>
        )}
      </div>
      {aviso && (
        <Alert variant="destructive">
          <AlertDescription>{aviso}</AlertDescription>
        </Alert>
      )}
      {editor && podeEditar && <BarraEditor editor={editor} />}
      <EditorContent editor={editor} />
      <MenuBarra menu={menu} />
    </div>
  );
}
