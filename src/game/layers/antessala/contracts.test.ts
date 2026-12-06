import { describe, expect, it } from "vitest";
import { LAB_MODELS, type LabGroup } from "../../lab/registry";
import { placesWithinReach, REACH_FLOOR } from "../../world/reach";
import { CONTRACTS } from "./contracts";
import { ANTESSALA_GRAPH, ANTESSALA_PLACES } from "./places";

const byId = new Map(CONTRACTS.map((c) => [c.id, c]));

/** Os ids do registro que o contrato cobre: a Antessala inteira e, do jogador, as mãos e o celular slider (o flip é prova do motor). */
const covered = (group: LabGroup, id: string) => group === "antessala" || (group === "jogador" && id !== "celular-flip");

describe("contratos · registro", () => {
  it("ids únicos", () => {
    expect(new Set(CONTRACTS.map((c) => c.id)).size).toBe(CONTRACTS.length);
  });

  it("bijeção com o registro só sobre estado modelo; pendente não cobra", () => {
    const registry = Object.entries(LAB_MODELS)
      .filter(([id, m]) => covered(m.group, id))
      .map(([id]) => id)
      .sort();
    const modelo = CONTRACTS.filter((c) => c.estado === "modelo")
      .map((c) => c.id)
      .sort();
    expect(modelo).toEqual(registry);
    for (const c of CONTRACTS.filter((x) => x.estado === "pendente")) expect(Object.hasOwn(LAB_MODELS, c.id), `${c.id} é pendente mas já está no registro`).toBe(false);
  });

  it("camada coerente com o grupo do registro; classe e medida iguais às do registro", () => {
    for (const c of CONTRACTS.filter((x) => x.estado === "modelo")) {
      const meta = LAB_MODELS[c.id as keyof typeof LAB_MODELS];
      expect(meta.group === "jogador" ? "jogador" : "antessala", c.id).toBe(c.camada);
      expect(meta.class, `${c.id}: classe`).toBe(c.classe);
      if ("size" in meta && meta.size) expect(c.cm, `${c.id}: cm`).toEqual(meta.size);
    }
  });
});

describe("contratos · registro aponta o contrato", () => {
  it("todo modelo coberto do registro traz o próprio contrato (e as peças da sala cinza, nenhum)", () => {
    for (const [id, m] of Object.entries(LAB_MODELS)) {
      if (covered(m.group, id)) expect(m.contract, id).toBe(byId.get(id));
      else expect(m.contract, id).toBeUndefined();
    }
  });
});

describe("contratos · pose e alcance", () => {
  it("toda pose.place existe em places.ts", () => {
    for (const c of CONTRACTS) if (c.pose) expect(Object.hasOwn(ANTESSALA_PLACES, c.pose.place), `${c.id}: ${c.pose.place}`).toBe(true);
  });

  it("objeto com interação e pose fica a no máximo 1,45 m (no chão) do lugar de onde se mexe nele", () => {
    const objs = CONTRACTS.filter((c) => c.interacao.length > 0 && c.pose).map((c) => ({ id: c.id, place: c.pose!.place, point: { x: c.pose!.at[0], z: c.pose!.at[2] } }));
    expect(objs.length).toBeGreaterThan(20);
    for (const r of placesWithinReach(ANTESSALA_GRAPH, objs)) expect(r.ok, `${r.id} a ${r.distance.toFixed(2)} m (teto ${REACH_FLOOR})`).toBe(true);
  });
});

describe("contratos · heróis (pergunta 6)", () => {
  it("heroi é exatamente maos, relogio, maquina, cadeado, gaveta, porta-norte, leitor, cartao, gato", () => {
    const heroes = CONTRACTS.filter((c) => c.heroi)
      .map((c) => c.id)
      .sort();
    expect(heroes).toEqual(["cadeado", "cartao", "gato", "gaveta", "leitor", "maos", "maquina", "porta-norte", "relogio"]);
  });
});

describe("contratos · forma", () => {
  it("origem base-centro, frente -z, slot e chaves de som no formato da bíblia de som §4.1", () => {
    for (const c of CONTRACTS) {
      expect(c.origem).toBe("base-centro");
      expect(c.frente).toBe("-z");
      expect(c.slot, c.id).toBe(`models/${c.camada}/${c.id}.glb`);
      for (const k of c.som) expect(k, `${c.id}: ${k}`).toMatch(/^(step|obj|mech|phone|elec|loop|odd|stem|ir):[a-z0-9-]+(:[a-z0-9-]+){1,3}$/);
      expect(
        c.cm.every((v) => v > 0),
        c.id,
      ).toBe(true);
      expect(c.aceite.length, `${c.id}: aceite`).toBeGreaterThan(0);
      expect(c.porque.length, c.id).toBeGreaterThan(10);
      expect(c.materiais.length, c.id).toBeGreaterThan(0);
    }
  });

  it("sem sigla nem nome de pessoa real: a muda leva etiqueta neutra", () => {
    expect(JSON.stringify(CONTRACTS)).not.toMatch(/\bTK\b/);
  });

  it("a chapa entra pendente com porque RASCUNHO e pose no balcão; o gato é pendente", () => {
    const chapa = byId.get("chapa");
    expect(chapa?.estado).toBe("pendente");
    expect(chapa?.porque).toContain("RASCUNHO");
    expect(chapa?.pose?.place).toBe("balcao");
    expect(byId.get("gato")?.estado).toBe("pendente");
  });

  it("as observações do dono (02/12) viram critério de aceite: mãos, celular e cabideiro", () => {
    const aceite = (id: string) => (byId.get(id)?.aceite ?? []).join(" ").toLowerCase();
    expect(aceite("maos")).toContain("aparência de mão");
    expect(aceite("celular-fechado")).toContain("luz suave da tela");
    expect(aceite("celular-aberto")).toContain("some quando a tela apaga");
    expect(aceite("cabideiro")).toContain("fora do eixo de nascimento");
  });
});
