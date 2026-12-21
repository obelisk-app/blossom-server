import {
  LoginModal,
  type LoginModalProps,
  NostrSessionProvider,
} from "@nostr-wot/ui";
import { createRoot } from "react-dom/client";
import "@nostr-wot/ui/styles.css";
import "./theme.css";

type Signer = Parameters<NonNullable<LoginModalProps["onLogin"]>>[0]["signer"];
const i = document.documentElement.lang === "es"
  ? 1
  : document.documentElement.lang === "pt"
  ? 2
  : 0;
const text = (en: string, es: string, pt: string) => [en, es, pt][i];
const dictionary: Record<string, string> = {
  "Scan QR": text("Scan QR", "Escanear QR", "Ler QR"),
  "Connecting": text("Connecting", "Conectando", "Conectando"),
  "Connect": text("Connect", "Conectar", "Conectar"),
  "Generating QR…": text("Generating QR…", "Generando QR…", "Gerando QR…"),
  "Signing in…": text("Signing in…", "Iniciando sesión…", "Entrando…"),
  "Paste a bunker:// URI from your remote signer": text(
    "Paste a bunker:// URI from your signer",
    "Pegá el enlace bunker:// de tu firmador",
    "Cole o link bunker:// do seu assinador",
  ),
  "Action required": text(
    "Action required",
    "Acción necesaria",
    "Ação necessária",
  ),
};
const title = text(
  "Connect to Blossom",
  "Conectate a Blossom",
  "Conecte-se ao Blossom",
);
const remote = {
  label: text("Signer app", "App de firma", "App de assinatura"),
  hint: text(
    "Scan a QR code or paste a bunker link",
    "Escaneá un QR o pegá un enlace bunker",
    "Leia um QR ou cole um link bunker",
  ),
};
const extension = {
  label: text(
    "Browser extension",
    "Extensión del navegador",
    "Extensão do navegador",
  ),
  hint: text(
    "Use your Nostr extension",
    "Usá tu extensión de Nostr",
    "Use sua extensão Nostr",
  ),
};
const unused = { label: "", hint: "" };
export async function connect(
  kind: 24242 | 27235,
  signal?: AbortSignal,
): Promise<Signer> {
  signal?.throwIfAborted();
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const previous = document.activeElement;
  const memory = new Map<string, string>();
  let finished = false;
  return await new Promise<Signer>((resolve, reject) => {
    function finish(signer?: Signer) {
      if (finished) {
        if (signer) void disconnect(signer);
        return;
      }
      finished = true;
      signal?.removeEventListener("abort", cancel);
      root.unmount();
      host.remove();
      memory.clear();
      if (previous instanceof HTMLElement) previous.focus();
      if (signer) resolve(signer);
      else reject(new DOMException("Cancelled", "AbortError"));
    }
    const cancel = () => finish();
    signal?.addEventListener("abort", cancel, { once: true });
    root.render(
      <NostrSessionProvider
        theme="la-crypta"
        autoRestore={false}
        signerStorage={{
          getItem: (k) => memory.get(k) ?? null,
          setItem: (k, v) => {
            if (!finished) memory.set(k, v);
          },
          removeItem: (k) => {
            memory.delete(k);
          },
        }}
      >
        <LoginModal
          open
          onClose={cancel}
          closeOnSuccess={false}
          onLogin={({ signer }) => finish(signer)}
          layout="create-first"
          title={title}
          subtitle={kind === 27235
            ? text(
              "Sign one request to open the operator panel.",
              "Firmá una solicitud para abrir el panel.",
              "Assine uma solicitação para abrir o painel.",
            )
            : text(
              "Approve this transfer with your Nostr account.",
              "Autorizá la transferencia con tu cuenta de Nostr.",
              "Autorize a transferência com sua conta Nostr.",
            )}
          slots={{
            header: (
              <span className="brand">
                <i className="mark" />Obelisk
              </span>
            ),
          }}
          methods={["nip07", "nip46"]}
          hideUnavailableNip07
          noExtensionCta={false}
          showRememberToggle={false}
          methodIcons={{
            nip07: <span className="extension-icon" />,
            nip46: <span className="phone-icon" />,
          }}
          nip46Metadata={{
            name: "Obelisk Blossom",
            url: location.origin,
            image: location.origin + "/blossom.svg",
          }}
          nip46Perms={"sign_event:" + kind}
          nip46Connection={{
            labels: {
              openSigner: text(
                "Open signer app",
                "Abrir firmador",
                "Abrir assinador",
              ),
              pasteUri: text("Paste link", "Pegar enlace", "Colar link"),
              copyUri: text("Copy link", "Copiar enlace", "Copiar link"),
              copied: text("Copied", "Copiado", "Copiado"),
              signerHint: remote.hint,
            },
          }}
          guide={{
            methods: {
              nip07: extension,
              nip46: remote,
              generate: unused,
              import: unused,
            },
            setup: () => null,
            fileIcon: null,
            stepHeader: (_, back) => (
              <>
                <button type="button" className="go-back" onClick={back}>
                  ‹ {text("Back", "Volver", "Voltar")}
                </button>
                <h2 tabIndex={-1}>{remote.label}</h2>
              </>
            ),
            translate: (s) => dictionary[s] ?? s,
            errorMessage: () =>
              text(
                "Could not connect. Try again.",
                "No se pudo conectar. Reintentá.",
                "Não foi possível conectar. Tente novamente.",
              ),
            closeLabel: text("Close", "Cerrar", "Fechar"),
            dialogLabel: title,
          }}
        />
      </NostrSessionProvider>,
    );
  });
}
export async function disconnect(signer: Signer) {
  if ("close" in signer && typeof signer.close === "function") {
    await signer.close();
  }
}
