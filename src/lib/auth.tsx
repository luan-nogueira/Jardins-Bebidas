"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { firebaseConfigurado, getFirebaseAuth, getDb } from "./firebase";
import { acessoExpirado, type Permissoes, type Usuario } from "./types";

/** Recado pra tela de login quando o sistema desloga alguém sozinho. */
export const AVISO_LOGIN = "jardins:aviso-login";

/** Sem perfil cadastrado = conta antiga/dona do sistema: acesso total. */
const PERMISSOES_TOTAL: Permissoes = {
  vendas: true,
  comandas: true,
  relatorios: true,
  produtos: true,
  clientes: true,
  financeiro: true,
  estoque: true,
  fornecedores: true,
  cozinha: true,
  verCusto: true,
  excluir: true,
};

/** Acesso revogado (ativo: false) — não vê nada, mesmo continuando logado. */
const PERMISSOES_NENHUMA: Permissoes = {
  vendas: false,
  comandas: false,
  relatorios: false,
  produtos: false,
  clientes: false,
  financeiro: false,
  estoque: false,
  fornecedores: false,
  cozinha: false,
  verCusto: false,
  excluir: false,
};

interface Autenticacao {
  usuario: User | null;
  /** Documento de permissões deste usuário — null se ele é a conta dona (sem restrição). */
  perfil: Usuario | null;
  permissoes: Permissoes;
  ehAdmin: boolean;
  /** Login de garçom: só a tela /garcom. */
  ehGarcom: boolean;
  carregando: boolean;
  /** Já sabe o perfil (papel/permissões) de quem está logado. */
  perfilPronto: boolean;
  /** O banco não respondeu o perfil (sem internet, banco fora): fica sem acesso, não vira admin. */
  perfilFalhou: boolean;
  /** Falso no modo demonstração — sem Firebase não há o que proteger. */
  exigeLogin: boolean;
  entrar: (email: string, senha: string) => Promise<void>;
  sair: () => Promise<void>;
  recuperarSenha: (email: string) => Promise<void>;
}

const AuthContext = createContext<Autenticacao | null>(null);

/** Traduz os códigos do Firebase pra algo que se entenda na tela. */
export function mensagemDeErro(erro: unknown): string {
  const codigo =
    typeof erro === "object" && erro && "code" in erro
      ? String((erro as { code: unknown }).code)
      : "";

  switch (codigo) {
    case "auth/invalid-email":
      return "E-mail inválido.";
    case "auth/user-disabled":
      return "Esta conta foi desativada.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "E-mail ou senha incorretos.";
    case "auth/too-many-requests":
      return "Muitas tentativas. Aguarde um pouco e tente de novo.";
    case "auth/network-request-failed":
      return "Sem conexão. Verifique a internet.";
    case "auth/missing-password":
      return "Digite a senha.";
    default:
      return "Não foi possível entrar. Tente novamente.";
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [usuario, setUsuario] = useState<User | null>(null);
  const [perfil, setPerfil] = useState<Usuario | null>(null);
  const [perfilDe, setPerfilDe] = useState<string | null>(null);
  // O perfil veio do banco (não da cópia guardada no aparelho).
  const [perfilConfirmado, setPerfilConfirmado] = useState(false);
  const [perfilFalhou, setPerfilFalhou] = useState(false);
  const [carregando, setCarregando] = useState(firebaseConfigurado);

  useEffect(() => {
    if (!firebaseConfigurado) return;
    return onAuthStateChanged(getFirebaseAuth(), (u) => {
      setUsuario(u);
      setCarregando(false);
    });
  }, []);

  // Escuta o documento de permissões do usuário logado (se existir).
  useEffect(() => {
    setPerfilConfirmado(false);
    setPerfilFalhou(false);
    if (!firebaseConfigurado || !usuario) {
      setPerfil(null);
      return;
    }
    return onSnapshot(
      doc(getDb(), "usuarios", usuario.uid),
      { includeMetadataChanges: true },
      (snap) => {
        const doBanco = !snap.metadata.fromCache;
        // Cópia do aparelho sem o documento não quer dizer "conta dona": espera o banco.
        if (!doBanco && !snap.exists()) return;
        setPerfil(snap.exists() ? ({ id: snap.id, ...snap.data() } as Usuario) : null);
        setPerfilConfirmado(doBanco);
        setPerfilFalhou(false);
        setPerfilDe(usuario.uid);
      },
      () => {
        setPerfilFalhou(true);
        setPerfilDe(usuario.uid);
      },
    );
  }, [usuario]);

  const entrar = useCallback(async (email: string, senha: string) => {
    await signInWithEmailAndPassword(getFirebaseAuth(), email.trim(), senha);
  }, []);

  const sair = useCallback(async () => {
    await signOut(getFirebaseAuth());
  }, []);

  const recuperarSenha = useCallback(async (email: string) => {
    await sendPasswordResetEmail(getFirebaseAuth(), email.trim());
  }, []);

  // Conta desativada nunca é admin e nunca tem permissão nenhuma, mesmo que
  // o papel salvo seja "admin" por engano — desativar sempre vence.
  // Freelancer: re-renderiza na hora exata em que o tempo de acesso acaba.
  const [, setTique] = useState(0);
  useEffect(() => {
    if (!perfil?.freelancer || !perfil.acessoAte) return;
    const falta = perfil.acessoAte - Date.now();
    if (falta <= 0 || falta > 2 ** 31 - 1) return;
    const t = setTimeout(() => setTique((n) => n + 1), falta + 500);
    return () => clearTimeout(t);
  }, [perfil]);

  // Freelancer vencido só sai quando o banco confirma: a cópia guardada no
  // aparelho pode ter a liberação antiga (trocou de celular, banco fora do ar).
  // O banco confere o tempo pelo relógio dele, então não abre brecha.
  const expirou = !!perfil && perfilConfirmado && acessoExpirado(perfil);
  const desativado = !!perfil && (perfil.ativo === false || expirou);
  // Sem perfil por erro do banco: ninguém vira admin por engano.
  const semPerfil = !perfil && perfilFalhou;
  const ehAdmin = !desativado && !semPerfil && (!perfil || perfil.papel === "admin");
  const ehGarcom = !desativado && perfil?.papel === "garcom";
  const permissoes = desativado || semPerfil
    ? PERMISSOES_NENHUMA
    : ehAdmin
      ? PERMISSOES_TOTAL
      : perfil!.permissoes;

  // Conta desativada: desloga na hora, não deixa nem carregar a tela.
  useEffect(() => {
    if (!desativado) return;
    if (expirou) {
      try {
        localStorage.setItem(AVISO_LOGIN, "Seu tempo de acesso (freelancer) terminou. Fale com o gerente pra liberar de novo.");
      } catch {}
      window.dispatchEvent(new Event(AVISO_LOGIN));
    }
    void signOut(getFirebaseAuth());
  }, [desativado, expirou]);

  const valor = useMemo<Autenticacao>(
    () => ({
      usuario,
      perfil,
      permissoes,
      ehAdmin,
      ehGarcom,
      carregando,
      perfilPronto: !firebaseConfigurado || (!!usuario && perfilDe === usuario.uid),
      perfilFalhou: semPerfil,
      exigeLogin: firebaseConfigurado,
      entrar,
      sair,
      recuperarSenha,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [usuario, perfil, perfilDe, carregando, entrar, sair, recuperarSenha, desativado, semPerfil],
  );

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}

export function useAuth(): Autenticacao {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth precisa estar dentro de <AuthProvider>");
  return ctx;
}
