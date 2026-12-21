import { useRef, useState } from "@hono/hono/jsx/dom";
import { bytes, type Language } from "../locale.ts";
import { messages } from "../messages.ts";
import { createClientId, isMediaFile } from "./helpers.ts";
import {
  type Item,
  requiresAuth,
  review,
  run,
  type Settings,
} from "./transfers.ts";
import type { MirrorItem, Tab, UploadFile } from "./types.ts";

export function App(
  { lang, settings: s }: { lang: Language; settings: Settings },
) {
  const t = messages[lang];
  const [tab, setTab] = useState<Tab>(s.upload ? "upload" : "mirror");
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [mirrors, setMirrors] = useState<MirrorItem[]>([]);
  const [input, setInput] = useState("");
  const [drag, setDrag] = useState(false);
  const [opt, setOpt] = useState(s.media && s.optimizeByDefault);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [parallel, setParallel] = useState(3);
  const picker = useRef<HTMLInputElement>(null);
  const running = useRef(false);
  const approval = useRef<AbortController | null>(null);
  const upload = tab === "upload";
  const queue: Item[] = upload ? files : mirrors;
  const pending = queue.filter((i) => i.status === "pending");
  const completed = queue.flatMap((i) => i.result ? [i.result.url] : []);
  const total = files.reduce((n, i) => n + i.file.size, 0);
  const sent = files.reduce(
    (n, i) =>
      n +
      i.file.size *
        (i.result ? 1 : i.status === "uploading" ? i.progress / 100 : 0),
    0,
  );
  function filter(keep: (i: Item) => boolean) {
    if (upload) setFiles(files.filter(keep));
    else setMirrors(mirrors.filter(keep));
  }
  function add(list: FileList | null) {
    if (!list || busy) return;
    setNotice("");
    setFiles([
      ...files,
      ...Array.from(
        list,
        (file): UploadFile => ({
          file,
          id: createClientId(),
          progress: 0,
          status: "pending",
          optimize: opt && isMediaFile(file),
        }),
      ),
    ]);
  }
  async function start(batch: Item[]) {
    if (running.current || !batch.length) return;
    running.current = true;
    setBusy(true);
    setNotice("");
    const paint = () =>
      upload ? setFiles([...files]) : setMirrors([...mirrors]);
    batch.forEach((i) => {
      i.status = "pending";
      i.error = undefined;
    });
    try {
      approval.current = new AbortController();
      await run(batch, s, parallel, t, paint, approval.current.signal);
    } catch {
      setNotice(t.failed);
    } finally {
      approval.current?.abort();
      running.current = false;
      approval.current = null;
      setBusy(false);
      paint();
    }
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(t.copied);
    } catch {
      setNotice(t.copyError);
    }
  }
  const auth = upload
    ? (files.length ? files.some((i) => requiresAuth(i, s)) : s.auth)
    : s.mirrorAuth;
  return (
    <>
      <div class="switch" role="group" aria-label={t.mode}>
        {(["upload", "mirror"] as const).filter((k) => s[k]).map((k) => (
          <button
            type="button"
            key={k}
            disabled={busy}
            aria-pressed={k === tab ? "true" : "false"}
            onClick={() => {
              setTab(k);
              setNotice("");
            }}
          >
            <i class={`icon ${k}`} />
            {t[k]}
          </button>
        ))}
      </div>
      {upload
        ? (
          <>
            <input
              type="file"
              hidden
              multiple
              ref={picker}
              onChange={(e) => {
                const field = e.target as HTMLInputElement;
                add(field.files);
                field.value = "";
              }}
            />
            <button
              type="button"
              class={`drop ${files.length ? "small" : ""} ${
                drag ? "drag" : ""
              }`}
              disabled={busy}
              onClick={() => picker.current?.click()}
              onDragOver={(e: DragEvent) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e: DragEvent) => {
                e.preventDefault();
                setDrag(false);
                add(e.dataTransfer?.files ?? null);
              }}
            >
              {!files.length && (
                <>
                  <span class="badge">
                    <i class="icon upload" />
                  </span>
                  <strong>{t.drop}</strong>
                  <span>{bytes(s.limit, lang)} {t.perFile}</span>
                </>
              )}
              <span class="button primary">
                {files.length ? t.add : t.browse}
              </span>
            </button>
            {s.media && (
              <label>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={opt}
                  onChange={() => {
                    setOpt(!opt);
                    setFiles(files.map((i) =>
                      i.result
                        ? i
                        : { ...i, optimize: !opt && isMediaFile(i.file) }
                    ));
                  }}
                />
                {t.optimize} · {bytes(s.mediaLimit, lang)}
              </label>
            )}
          </>
        )
        : !mirrors.length
        ? (
          <div class="review">
            <label for="links">{t.links}</label>
            <p>{t.hint}</p>
            <textarea
              id="links"
              disabled={busy}
              value={input}
              placeholder="https://blossom.example/…"
              onInput={(e) => {
                setInput((e.target as HTMLTextAreaElement).value);
                setNotice("");
              }}
            />
            <button
              type="button"
              class="button primary"
              disabled={busy || !input.trim()}
              onClick={() => {
                const items = review(input);
                if (items) {
                  setMirrors(items);
                  setNotice("");
                } else setNotice(t.invalid);
              }}
            >
              {t.review}
            </button>
          </div>
        )
        : (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setInput(mirrors.map((i) => i.displayUrl).join("\n"));
              setMirrors([]);
            }}
          >
            {t.edit}
          </button>
        )}
      {queue.length > 0 && (
        <div class="queue">
          {upload && files.length > 1 && total > 0 &&
            (busy || completed.length > 0) && (
            <div class="overall">
              <label for="total-progress">
                {t.overall} · {bytes(Math.floor(sent), lang)} /{" "}
                {bytes(total, lang)}
              </label>
              <progress id="total-progress" max={total} value={sent} />
            </div>
          )}
          {queue.map((item) => (
            <div key={item.id} class="entry">
              <div>
                <strong>
                  {"file" in item ? item.file.name : item.displayUrl}
                </strong>
                <p role="status">
                  {"file" in item ? `${bytes(item.file.size, lang)} · ` : ""}
                  {item.status === "done" && !upload
                    ? t.mirrored
                    : t[item.status]}{" "}
                  {item.error && <span class="error">{item.error}</span>}
                </p>
                {item.status === "uploading" && (
                  <progress max="100" value={item.progress} />
                )}
                {item.result && (
                  <a href={item.result.url} target="_blank" rel="noreferrer">
                    {item.result.url}
                  </a>
                )}
                {s.media && "file" in item && isMediaFile(item.file) &&
                  !item.result && (
                  <label>
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={item.optimize}
                      onChange={() => {
                        item.optimize = !item.optimize;
                        setFiles([...files]);
                      }}
                    />
                    {t.optimize}
                  </label>
                )}
              </div>
              {item.result && (
                <button
                  type="button"
                  onClick={() => copy(item.result!.url)}
                >
                  {t.copy}
                </button>
              )}
              {item.status === "error" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => start([item])}
                >
                  {t.retry}
                </button>
              )}
              <button
                type="button"
                aria-label={t.remove}
                disabled={busy}
                onClick={() => filter((i) => i !== item)}
              >
                ×
              </button>
            </div>
          ))}
          {pending.length > 1 && (
            <label>
              {t.parallel}
              <select
                disabled={busy}
                value={parallel}
                onChange={(e) =>
                  setParallel(Number((e.target as HTMLSelectElement).value))}
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
          )}
          {busy && queue.some((i) => i.status === "signing") && (
            <button
              type="button"
              onClick={() => approval.current?.abort()}
            >
              {t.cancel}
            </button>
          )}
          {pending.length > 0 && (
            <button
              type="button"
              class="button primary"
              disabled={busy}
              onClick={() => start(pending)}
            >
              {t[tab]} · {pending.length}
            </button>
          )}
          {completed.length > 0 && (
            <div class="actions">
              <button type="button" onClick={() => copy(completed.join("\n"))}>
                {t.copyAll}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => filter((i) => !i.result)}
              >
                {t.clear}
              </button>
            </div>
          )}
        </div>
      )}
      {notice && <p role="status" class="notice">{notice}</p>}
      <div class="privacy">
        <i class="icon lock" />
        <p>
          {auth && (
            <>
              {t.sign}
              <br />
            </>
          )}
          {t.privacy}
        </p>
      </div>
    </>
  );
}
