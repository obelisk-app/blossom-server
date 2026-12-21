const main = document.querySelector("#operator");
const lang = document.documentElement.lang;
const t = (en, es, pt) => lang === "es" ? es : lang === "pt" ? pt : en;
const labels = {
  referenceAccounts: t(
    "Reference accounts",
    "Cuentas de referencia",
    "Contas de referência",
  ),
  manualAllow: t("Always allow", "Permitir siempre", "Sempre permitir"),
  blocked: t("Blocked accounts", "Cuentas bloqueadas", "Contas bloqueadas"),
  maxHops: t("Maximum hops", "Saltos máximos", "Máximo de saltos"),
  tier1: t("Tier 1 · days", "Nivel 1 · días", "Nível 1 · dias"),
  tier2: t("Tier 2 · days", "Nivel 2 · días", "Nível 2 · dias"),
  minutes: t(
    "Interval · minutes",
    "Intervalo · minutos",
    "Intervalo · minutos",
  ),
  enabled: t("Automatic pruning", "Limpieza automática", "Limpeza automática"),
  ownerless: t(
    "Remove files without owners",
    "Eliminar archivos sin dueño",
    "Excluir arquivos sem dono",
  ),
};
const title = t("Administration", "Administración", "Administração");
const reviewText = t("Review changes", "Revisar cambios", "Revisar alterações");
const logout = t("Sign out", "Cerrar sesión", "Sair");
const invalid = t(
  "Check the keys and ranges. Blocked accounts cannot also be allowed.",
  "Revisá los rangos y las claves. No se puede permitir una cuenta bloqueada.",
  "Confira os limites e as chaves. Contas bloqueadas não podem ser permitidas.",
);
const expired = t(
  "Session or review expired. Sign in again.",
  "Sesión o revisión vencida. Volvé a entrar.",
  "Sessão ou revisão expirada. Entre novamente.",
);
const failed = t(
  "Could not complete the request. Check the operator account and try again.",
  "No se pudo completar. Revisá la cuenta del operador y reintentá.",
  "Não foi possível concluir. Confira a conta do operador e tente de novo.",
);
const notice = el("p", "notice");
notice.setAttribute("role", "status");
let session = "", timer, working = false;
function el(tag, cn, ...children) {
  const node = document.createElement(tag);
  node.className = cn;
  node.append(...children);
  return node;
}
function button(text, action, cn = "button outline") {
  const b = el("button", cn, text);
  b.type = "button";
  b.onclick = async () => {
    if (working) return;
    working = true;
    b.disabled = true;
    notice.textContent = "";
    try {
      await action();
    } catch (e) {
      if (e.name !== "AbortError") {
        notice.textContent = e.message === invalid ? invalid : failed;
      }
    } finally {
      working = false;
      b.disabled = false;
    }
  };
  return b;
}
async function post(
  path,
  body = {},
  authorization = session ? "Bearer " + session : "",
) {
  const res = await fetch("/admin/" + path, {
    method: "POST",
    credentials: "omit",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      ...(authorization ? { Authorization: authorization } : {}),
    },
    body: JSON.stringify(body),
  });
  if ([401, 409].includes(res.status)) {
    gate(expired);
    throw new DOMException("Expired", "AbortError");
  }
  if (!res.ok) throw Error(res.status === 400 ? invalid : failed);
  return res.json();
}
function gate(message = "") {
  main.classList.remove("lc-console");
  document.querySelector("body > header").hidden = false;
  clearTimeout(timer);
  session = "";
  notice.textContent = message;
  main.replaceChildren(
    el(
      "section",
      "lc-card access",
      el("div", "eyebrow", el("i", "mark"), "BLOSSOM"),
      el("h1", "", title),
      el(
        "p",
        "",
        t(
          "Only the server operator can manage upload access and file retention. Sign one Nostr request for a 10-minute session.",
          "Solo el operador puede gestionar las subidas y la retención. Firmá una solicitud de Nostr para abrir una sesión de 10 minutos.",
          "Só o operador pode gerenciar envios e retenção. Assine uma solicitação Nostr para abrir uma sessão de 10 minutos.",
        ),
      ),
      button(
        t("Sign in with Nostr", "Ingresar con Nostr", "Entrar com Nostr"),
        login,
        "button primary",
      ),
      notice,
    ),
  );
}
async function login() {
  const sdk = await import("/signer.js?v=1");
  const signer = await sdk.connect(27235);
  try {
    const data = await post("challenge");
    const payload = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify(data)),
    );
    const hash = Array.from(
      new Uint8Array(payload),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
    const event = await signer.signEvent({
      kind: 27235,
      created_at: Math.floor(Date.now() / 1000),
      content: "",
      tags: [["u", location.origin + "/admin/login"], ["method", "POST"], [
        "payload",
        hash,
      ]],
    });
    const state = await post(
      "login",
      data,
      "Nostr " + btoa(JSON.stringify(event)),
    );
    session = state.token;
    timer = setTimeout(() => gate(expired), 600000);
    panel(state);
  } finally {
    await sdk.disconnect(signer);
  }
}
const signOut = () =>
  button(logout, async () => {
    try {
      await post("logout");
    } finally {
      gate();
    }
  });
const card = (name, icon, description) =>
  el(
    "section",
    "lc-card",
    el("h2", "", el("i", "icon " + icon), name),
    el("p", "", description),
  );
function panel(state) {
  const { policy, stats, tiers } = state;
  document.querySelector("body > header").hidden = true;
  main.classList.add("lc-console");
  const brand = el(
    "a",
    "lc-brand",
    el("i", "lc-product"),
    "Obelisk",
    el("em", "", "Blossom"),
  );
  brand.href = `/?lang=${lang}`;
  const identity = el(
    "a",
    "",
    el("span", "lc-avatar", "OP"),
    el(
      "span",
      "",
      t("Operator", "Operador", "Operador"),
      el("small", "", state.npub.slice(0, 12) + "…" + state.npub.slice(-6)),
    ),
  );
  identity.href = `https://obelisk.ar/p/${state.npub}`;
  identity.target = "_blank";
  identity.rel = "noreferrer";
  const links = el("nav", "lc-links");
  links.setAttribute("aria-label", title);
  const profile = el("div", "lc-identity", identity, signOut());
  const rail = el(
    "aside",
    "lc-rail",
    brand,
    links,
    el("div", "lc-rail-bottom", profile),
  );
  const banner = el("div", "admin-header-bar");
  const content = el("div", "lc-grid-bg");
  const controls = el("div", "actions save-bar");
  main.replaceChildren(
    rail,
    el("div", "lc-workspace", banner, content, controls),
  );
  const fields = {};
  function field(name, value, min, max) {
    const input = el(Array.isArray(value) ? "textarea" : "input", "");
    input.name = name;
    fields[name] = input;
    if (Array.isArray(value)) {
      input.value = value.join("\n");
      input.spellcheck = false;
      input.rows = Math.min(10, Math.max(3, value.length * 3));
      input.placeholder = "npub1…";
    } else if (typeof value === "boolean") {
      input.type = "checkbox";
      input.checked = value;
      return el("label", "toggle", input, labels[name]);
    } else {
      input.type = "number";
      input.value = value;
      input.required = true;
      input.min = min;
      input.max = max;
    }
    return el("label", "field", labels[name], input);
  }
  const stat = (label, value) =>
    el(
      "div",
      "lc-card",
      el("p", "", label),
      el("strong", "", value.toLocaleString(lang)),
    );
  const metrics = el(
    "div",
    "metrics",
    stat(t("Files", "Archivos", "Arquivos"), stats.blobCount),
    stat(
      t("Storage", "Almacenamiento", "Armazenamento"),
      (stats.totalSize / 1048576).toLocaleString(lang, {
        maximumFractionDigits: 2,
      }) + " MB",
    ),
    stat(t("Tier 1", "Nivel 1", "Nível 1"), tiers[0]),
    stat(t("Tier 2", "Nivel 2", "Nível 2"), tiers[1]),
  );
  const wot = card(
    t("Web of trust", "Red de confianza", "Rede de confiança"),
    "settings",
    t(
      "One npub or hex key per line. Allowing an account grants tier 1 upload access only.",
      "Una npub o clave hex por línea. Permitir una cuenta solo habilita subidas de nivel 1.",
      "Uma npub ou chave hex por linha. Permitir uma conta só libera envios de nível 1.",
    ),
  );
  for (const k of ["referenceAccounts", "manualAllow", "blocked", "maxHops"]) {
    wot.append(field(k, policy[k], 1, 3));
  }
  const prune = card(
    t("File retention", "Retención de archivos", "Retenção de arquivos"),
    "activity",
    t(
      "Days since last access or upload. Tier 1 must keep files at least as long as tier 2.",
      "Días desde el último acceso o subida. El nivel 1 debe retener al menos tanto como el nivel 2.",
      "Dias desde o último acesso ou envio. O nível 1 deve manter arquivos pelo menos tanto quanto o nível 2.",
    ),
  );
  const r = policy.retention;
  prune.append(
    field("enabled", r.enabled),
    el(
      "div",
      "pair",
      field("tier1", r.tier1, 1, 3650),
      field("tier2", r.tier2, 1, 3650),
    ),
    field("minutes", r.minutes, 5, 1440),
    field("ownerless", r.ownerless),
  );
  const updated = t(
    "Last graph rebuild",
    "Última actualización de la red",
    "Última atualização da rede",
  ) + " · " + new Date(state.builtAt * 1000).toLocaleString(lang);
  const info = el(
    "section",
    "lc-card",
    el("h2", "", t("Graph status", "Estado de la red", "Estado da rede")),
    el("p", "", updated),
    el(
      "p",
      "",
      state.truncated
        ? t(
          "Fetch budget reached",
          "Límite de consultas alcanzado",
          "Limite de consultas atingido",
        )
        : t(
          "Within fetch budget",
          "Dentro del límite de consultas",
          "Dentro do limite de consultas",
        ),
    ),
  );
  const sections = [
    [
      t("Overview", "Resumen", "Visão geral"),
      t("Storage and graph", "Almacenamiento y red", "Armazenamento e rede"),
      t(
        "Check stored files and the latest trust graph.",
        "Consultá los archivos y la última actualización de la red.",
        "Confira os arquivos e a atualização da rede.",
      ),
      "activity",
      el("div", "stack", metrics, info),
    ],
    [
      t("Access", "Acceso", "Acesso"),
      t("Accounts and hops", "Cuentas y saltos", "Contas e saltos"),
      t(
        "Choose who can upload and mirror files.",
        "Elegí quién puede subir y copiar archivos.",
        "Escolha quem pode enviar e espelhar arquivos.",
      ),
      "lock",
      wot,
    ],
    [
      t("Retention", "Retención", "Retenção"),
      t("Tiers and schedule", "Niveles y frecuencia", "Níveis e frequência"),
      t(
        "Set how long each tier keeps its files.",
        "Definí cuánto tiempo se guardan los archivos de cada nivel.",
        "Defina por quanto tempo cada nível mantém os arquivos.",
      ),
      "settings",
      prune,
    ],
  ];
  let active = 0;
  const form = el("form", "", ...sections.map((s) => s[4]));
  form.onsubmit = (e) => e.preventDefault();
  const review = button(
    t("Preview & review", "Vista previa y revisión", "Prévia e revisão"),
    async () => {
      const invalidField = form.querySelector(":invalid");
      if (invalidField) {
        showForm(sections.findIndex((s) => s[4].contains(invalidField)));
        form.reportValidity();
        return;
      }
      const list = (k) => fields[k].value.split(/[,\s]+/).filter(Boolean);
      const retention = {
        enabled: fields.enabled.checked,
        ownerless: fields.ownerless.checked,
        tier1: +fields.tier1.value,
        tier2: +fields.tier2.value,
        minutes: +fields.minutes.value,
      };
      const result = await post("review", {
        referenceAccounts: list("referenceAccounts"),
        manualAllow: list("manualAllow"),
        blocked: list("blocked"),
        maxHops: +fields.maxHops.value,
        retention,
      });
      const before = { ...policy, ...policy.retention },
        after = { ...result.policy, ...result.policy.retention };
      const changes = Object.keys(labels).filter((k) =>
        JSON.stringify(before[k]) !== JSON.stringify(after[k])
      );
      const body = el("section", "lc-card review");
      const format = (v) =>
        Array.isArray(v)
          ? v.join("\n") || "∅"
          : typeof v === "boolean"
          ? (v ? t("On", "Sí", "Sim") : t("Off", "No", "Não"))
          : String(v);
      for (const k of changes) {
        body.append(
          el("h2", "", labels[k]),
          el(
            "pre",
            "old",
            t("Current", "Actual", "Atual") + ": " + format(before[k]),
          ),
          el(
            "pre",
            "next",
            t("Proposed", "Propuesta", "Proposta") + ": " + format(after[k]),
          ),
        );
      }
      if (!changes.length) {
        body.append(
          el("p", "", t("No changes", "Sin cambios", "Sem alterações")),
        );
      }
      if (changes.some((k) => ["referenceAccounts", "maxHops"].includes(k))) {
        body.append(
          el(
            "p",
            "warn",
            t(
              "Only manually allowed accounts can upload while the new graph builds.",
              "Solo las cuentas permitidas manualmente podrán subir archivos mientras se recalcula la red.",
              "Só contas permitidas manualmente poderão enviar arquivos durante o recálculo da rede.",
            ),
          ),
        );
      }
      body.append(
        el(
          "h2",
          "",
          t(
            "Pruning preview",
            "Vista previa de limpieza",
            "Prévia da limpeza",
          ) + " · " + result.count,
        ),
        el(
          "p",
          "",
          t(
            "First batch only, using current tiers and proposed retention. Up to 50 hashes shown. Saving affects future deletions. No files are removed now.",
            "Solo el primer lote, con los niveles actuales y la retención propuesta. Se muestran hasta 50 hashes. Guardar afecta las eliminaciones futuras. Ahora no se borra nada.",
            "Apenas o primeiro lote, com níveis atuais e retenção proposta. Até 50 hashes. Salvar altera as exclusões futuras. Nenhum arquivo será excluído agora.",
          ),
        ),
      );
      if (result.files.length) {
        body.append(el("pre", "", result.files.join("\n")));
      }
      const actions = el(
        "div",
        "actions",
        button(t("Back", "Volver", "Voltar"), () => showForm()),
      );
      if (changes.length) {
        actions.append(
          button(
            t("Confirm & save", "Confirmar y guardar", "Confirmar e salvar"),
            async () => {
              await post("apply", { id: result.id, confirm: true });
              gate(
                t(
                  "Saved. Access updates shortly. Retention applies at the next scheduled check.",
                  "Guardado. Los accesos se actualizan en breve. La retención se aplica en el próximo ciclo.",
                  "Salvo. O acesso será atualizado em breve. A retenção vale a partir do próximo ciclo.",
                ),
              );
            },
            "button primary",
          ),
        );
      }
      render(
        reviewText,
        t(
          "Check the proposed policy before saving.",
          "Revisá la política antes de guardar.",
          "Confira a política antes de salvar.",
        ),
        body,
        actions,
      );
    },
    "button primary",
  );
  function render(label, blurb, view, actions) {
    banner.replaceChildren(
      el("div", "", el("h1", "", label), el("p", "", blurb)),
    );
    content.replaceChildren(view);
    content.scrollTop = 0;
    controls.replaceChildren(notice, actions);
    [...links.children].forEach((link, i) => {
      if (view === form && i === active) {
        link.setAttribute("aria-current", "page");
      } else link.removeAttribute("aria-current");
    });
  }
  function showForm(index = active) {
    active = index;
    sections.forEach((s, i) => s[4].hidden = i !== active);
    const [label, , blurb] = sections[active];
    render(label, blurb, form, review);
  }
  sections.forEach(([label, description, , icon], i) => {
    const link = button("", () => showForm(i), "lc-nav-item");
    link.append(
      el("i", `icon ${icon}`),
      el("span", "", label, el("small", "", description)),
    );
    links.append(link);
  });
  showForm();
}
globalThis.addEventListener("pagehide", () => gate());
gate();
