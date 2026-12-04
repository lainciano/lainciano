/**
 * Campo de visão (controles R5, §5.1). O ajuste fala em graus HORIZONTAIS de uma tela 16:9; o save guarda o vertical
 * correspondente e o motor o corrige pela proporção da janela (Hor+): paisagem larga não passa de 105° na horizontal;
 * em pé o vertical é fixo em 78°. A câmera só muda de FOV aqui (no resize e no ajuste), nunca para compor uma cena.
 */

export const FOV_STEPS_H = [80, 90, 95, 100, 105] as const;
const REFERENCE_ASPECT = 16 / 9;
const MAX_HORIZONTAL = 105;
const PORTRAIT_VERTICAL = 78;
/** Marca no save: o convite a girar o celular já saiu uma vez. */
export const ROTATE_FLAG = "convite:girar";

const RAD = Math.PI / 180;
/** Leva um ângulo (graus) de um eixo ao outro: `scale` é a razão entre os dois lados da tela. */
const across = (deg: number, scale: number) => (2 * Math.atan(Math.tan((deg * RAD) / 2) * scale)) / RAD;

export const horizontalFov = (vertical: number, aspect: number) => across(vertical, aspect);

/** O vertical que o save guarda para um ajuste horizontal de 16:9 (uma casa decimal). */
export const verticalFromHorizontal = (horizontal: number) => Math.round(across(horizontal, 1 / REFERENCE_ASPECT) * 10) / 10;

/** O número dos ajustes: o horizontal em 16:9 do vertical guardado (saves antigos acima do teto mostram o teto). */
export const horizontalSetting = (vertical: number) => Math.min(MAX_HORIZONTAL, Math.round(horizontalFov(vertical, REFERENCE_ASPECT)));

/** O vertical que a câmera usa numa janela de proporção `aspect` (largura / altura). */
export function cameraFov(vertical: number, aspect: number): number {
  if (!(aspect > 0) || !Number.isFinite(aspect)) return vertical;
  if (aspect < 1) return PORTRAIT_VERTICAL;
  return horizontalFov(vertical, aspect) > MAX_HORIZONTAL ? across(MAX_HORIZONTAL, 1 / aspect) : vertical;
}

/** Celular em pé (toque), ainda sem convite: "gire o celular para ver mais", uma vez, sem bloquear. */
export function shouldInviteRotate(aspect: number, coarse: boolean, flags: Record<string, boolean>): boolean {
  return coarse && aspect < 1 && flags[ROTATE_FLAG] !== true;
}
