import { STRINGS } from "../shell/strings";
import type { PanelsUi } from "./panels";
import type { PhoneUi } from "./phone";

/**
 * Abrir e fechar painel também falam na região viva (controles R22): embrulha o que a sessão manda à casca e anuncia
 * só a transição (trocar de nível no leitor ou andar no menu do celular não é abrir).
 */
type Ui = PanelsUi & Pick<PhoneUi, "phone">;

export function announcePanels(ui: Ui, say: (text: string) => void): Ui {
  const open = new Map<string, string>();
  const track = (panel: string, title: string | null) => {
    const was = open.get(panel);
    if (title !== null) {
      open.set(panel, title);
      if (was === undefined) say(`${STRINGS.opened}: ${title}`);
    } else if (was !== undefined) {
      open.delete(panel);
      say(`${STRINGS.closed}: ${was}`);
    }
  };
  return {
    places: (list) => {
      ui.places(list);
      track("places", list ? STRINGS.panelPlaces : null);
    },
    examine: (info) => {
      ui.examine(info);
      track("examine", info?.title ?? null);
    },
    focus: (on) => {
      ui.focus(on);
      track("focus", on ? STRINGS.panelFocus : null);
    },
    reader: (view) => {
      ui.reader(view);
      track("reader", view?.doc.title ?? null);
    },
    phone: (view) => {
      ui.phone(view);
      track("phone", view ? STRINGS.panelPhone : null);
    },
  };
}
