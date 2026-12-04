import { describe, expect, it, vi } from "vitest";
import type { Doc } from "../layers/types";
import { announcePanels } from "./announcePanels";
import type { PhoneView } from "./phone";

describe("região viva: abrir e fechar painel anunciam (R22)", () => {
  it("cada painel anuncia ao abrir e ao fechar, e repassa à casca", () => {
    const ui = { places: vi.fn(), examine: vi.fn(), focus: vi.fn(), reader: vi.fn(), phone: vi.fn() };
    const heard: string[] = [];
    const wrapped = announcePanels(ui, (t) => heard.push(t));
    wrapped.places([]);
    wrapped.places(null);
    wrapped.examine({ title: "caneca", text: "x" });
    wrapped.examine(null);
    wrapped.focus(true);
    wrapped.focus(false);
    const view = { doc: { id: "carta", title: "carta", text: "" } as Doc, clean: false };
    wrapped.reader(view);
    wrapped.reader({ ...view, clean: true });
    wrapped.reader(null);
    wrapped.phone({} as PhoneView);
    wrapped.phone({} as PhoneView);
    wrapped.phone(null);
    wrapped.phone(null);
    expect(heard).toEqual([
      "aberto: lugares", "fechado: lugares",
      "aberto: caneca", "fechado: caneca",
      "aberto: painel", "fechado: painel",
      "aberto: carta", "fechado: carta",
      "aberto: celular", "fechado: celular",
    ]);
    expect(ui.reader).toHaveBeenCalledTimes(3);
    expect(ui.phone).toHaveBeenCalledTimes(4);
  });
});
