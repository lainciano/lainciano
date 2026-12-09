import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { ENTRADA_BOOT_SCRIPT, ENTRADA_SEEN_KEY, READING_BOOT_SCRIPT, STORAGE_KEYS } from "@/interaction/boot";

type Env = {
  stored?: Record<string, string>;
  session?: Record<string, string>;
  storageThrows?: boolean;
  ua?: string;
  reduced?: boolean;
  webdriver?: boolean;
  noShowModal?: boolean;
  reading?: "on" | "off";
  setItemThrows?: boolean;
  path?: string;
  search?: string;
  memory?: number;
  cores?: number;
  saveData?: boolean;
};

function run(script: string, env: Env) {
  const opened = { value: false };
  const html = { dataset: (env.reading ? { reading: env.reading } : {}) as Record<string, string> };
  const stored: Record<string, string> = { ...env.stored };
  const session: Record<string, string> = { ...env.session };
  const storage = (bag: Record<string, string>) => ({
    getItem: (key: string) => {
      if (env.storageThrows) throw new Error("blocked");
      return bag[key] ?? null;
    },
    setItem: (key: string, value: string) => {
      if (env.setItemThrows) throw new Error("quota");
      bag[key] = value;
    },
  });
  const context = {
    URLSearchParams,
    location: { pathname: env.path ?? "/", search: env.search ?? "" },
    localStorage: storage(stored),
    sessionStorage: storage(session),
    navigator: {
      userAgent: env.ua ?? "Mozilla/5.0",
      webdriver: Boolean(env.webdriver),
      deviceMemory: env.memory ?? 8,
      hardwareConcurrency: env.cores ?? 8,
      connection: { saveData: Boolean(env.saveData) },
    },
    matchMedia: () => ({ matches: Boolean(env.reduced) }),
    document: {
      documentElement: html,
      getElementById: () => (env.noShowModal ? {} : { showModal: () => (opened.value = true) }),
    },
  };
  vm.runInNewContext(script, context);
  return { opened: opened.value, reading: html.dataset.reading, entrada: html.dataset.entrada, stored };
}

describe("ENTRADA_BOOT_SCRIPT", () => {
  it("abre na raiz e marca data-entrada", () => {
    const r = run(ENTRADA_BOOT_SCRIPT, {});
    expect(r.opened).toBe(true);
    expect(r.entrada).toBe("open");
  });
  it("uma vez por aba", () =>
    expect(run(ENTRADA_BOOT_SCRIPT, { session: { [ENTRADA_SEEN_KEY]: "1" } }).opened).toBe(false));
  it("não abre em link direto (qualquer rota que não seja a raiz)", () => {
    expect(run(ENTRADA_BOOT_SCRIPT, { path: "/work" }).opened).toBe(false);
    expect(run(ENTRADA_BOOT_SCRIPT, { path: "/blog/um-post" }).opened).toBe(false);
  });
  it("não abre com o link do jogo nem com ?entrada=0", () => {
    expect(run(ENTRADA_BOOT_SCRIPT, { search: "?jogo=1" }).opened).toBe(false);
    expect(run(ENTRADA_BOOT_SCRIPT, { search: "?entrada=0" }).opened).toBe(false);
  });
  it("não abre para robôs nem navegador automatizado", () => {
    expect(run(ENTRADA_BOOT_SCRIPT, { ua: "Googlebot/2.1" }).opened).toBe(false);
    expect(run(ENTRADA_BOOT_SCRIPT, { ua: "Mozilla/5.0 HeadlessChrome/120" }).opened).toBe(false);
    expect(run(ENTRADA_BOOT_SCRIPT, { webdriver: true }).opened).toBe(false);
  });
  it("não abre em aparelho fraco", () => {
    expect(run(ENTRADA_BOOT_SCRIPT, { memory: 2 }).opened).toBe(false);
    expect(run(ENTRADA_BOOT_SCRIPT, { cores: 2 }).opened).toBe(false);
    expect(run(ENTRADA_BOOT_SCRIPT, { saveData: true }).opened).toBe(false);
  });
  it("não abre em modo leitura, nem forçado", () => {
    expect(run(ENTRADA_BOOT_SCRIPT, { reading: "on" }).opened).toBe(false);
    expect(run(ENTRADA_BOOT_SCRIPT, { reading: "on", search: "?entrada=1" }).opened).toBe(false);
  });
  it("?entrada=1 força (e2e e fotos), mesmo com webdriver, aba vista ou aparelho fraco", () => {
    expect(run(ENTRADA_BOOT_SCRIPT, { webdriver: true, search: "?entrada=1" }).opened).toBe(true);
    expect(run(ENTRADA_BOOT_SCRIPT, { session: { [ENTRADA_SEEN_KEY]: "1" }, search: "?entrada=1", memory: 1 }).opened).toBe(true);
  });
  it("não grava a escolha de som (o som é só a chave do navbar)", () =>
    expect(run(ENTRADA_BOOT_SCRIPT, {}).stored[STORAGE_KEYS.sound]).toBeUndefined());
  it("não quebra sem showModal nem com storage bloqueado", () => {
    expect(() => run(ENTRADA_BOOT_SCRIPT, { noShowModal: true })).not.toThrow();
    expect(run(ENTRADA_BOOT_SCRIPT, { storageThrows: true }).opened).toBe(false);
  });
});

describe("READING_BOOT_SCRIPT", () => {
  it("reduced motion sem preferência liga", () => expect(run(READING_BOOT_SCRIPT, { reduced: true }).reading).toBe("on"));
  it("off explícito vence reduced motion", () =>
    expect(run(READING_BOOT_SCRIPT, { reduced: true, stored: { [STORAGE_KEYS.reading]: "off" } }).reading).toBe("off"));
  it("storage bloqueado cai para off", () => expect(run(READING_BOOT_SCRIPT, { storageThrows: true }).reading).toBe("off"));
});
