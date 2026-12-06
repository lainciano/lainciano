import type * as THREE from "three";

/**
 * Contrato do kit de materiais do jogo (contrato §3; o kit é o de alta fidelidade, `render/hdKit.ts`, desde o T4):
 * tudo o que sai dele é compartilhado e só morre no `dispose()` do
 * kit, chamado pelo `engine.dispose()`. As camadas não descartam o que vem do kit.
 *
 * Convenção de cor do protótipo 7 (aprovado): lá o three r128 não tinha gestão de cor, então os hex dos
 * materiais e das luzes e os pixels dos canvas valiam como números lineares, e o pós aplicava a gama 1/2.2.
 * Para manter a mesma paleta com os mesmos números, o kit lê `color`/`emissive`/`specular` como lineares, seja
 * número (`0x8a867d`) ou texto CSS (`"#8a867d"`, `"rgb(…)"`), igual ao `protoColor`; um `THREE.Color` pronto
 * passa como está (já no espaço de trabalho). As texturas de canvas nascem com `NoColorSpace` (sem decodificar
 * sRGB). Com isso,
 * uma cor sem luz sai na tela igual ao protótipo; o que muda com a luz física do 0.186 se recalibra nas
 * intensidades.
 */
/**
 * O que `phong` e `basic` devolvem, visto de fora: um material com cor e mapa. O kit (`render/hdKit.ts`) devolve o
 * material físico remendado.
 */
export type KitMaterial = THREE.Material & { color: THREE.Color; map: THREE.Texture | null };
/** O que `phong` devolve: o de `basic` mais emissivo (Phong e o material físico têm). */
export type KitLit = KitMaterial & { emissive: THREE.Color; emissiveIntensity: number };

export type MaterialKit = {
  phong(o: THREE.MeshPhongMaterialParameters): KitLit;
  basic(o: THREE.MeshBasicMaterialParameters): KitMaterial;
  /**
   * Gêmeo de luz assada de um material (lote estático): o mesmo material com a luz assada ligada (`render/surface.ts`).
   * Um gêmeo por material de origem, compartilhado e descartado com o kit. Material sem luz volta como está.
   */
  baked(source: THREE.Material): THREE.Material;
  texture(
    key: string,
    draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
    size: 64 | 128 | 256,
  ): THREE.CanvasTexture;
  dispose(): void;
};

/** Uma cor da paleta do protótipo 7 (hex ou texto CSS lido como linear, como no r128). */
export function protoColor(three: typeof THREE, value: number | string): THREE.Color {
  const color = new three.Color();
  return typeof value === "number" ? color.setHex(value, three.LinearSRGBColorSpace) : color.setStyle(value, three.LinearSRGBColorSpace);
}
