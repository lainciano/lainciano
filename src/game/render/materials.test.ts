import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { protoColor } from "./materials";

const rgb = (c: THREE.Color) => [c.r, c.g, c.b];

describe("convenção de cor do protótipo (hex e texto lidos como lineares)", () => {
  it("protoColor lê número e texto CSS iguais, sem conversão sRGB", () => {
    expect(rgb(protoColor(THREE, 0x8a867d))).toEqual([0x8a / 255, 0x86 / 255, 0x7d / 255]);
    expect(rgb(protoColor(THREE, "#8a867d"))).toEqual(rgb(protoColor(THREE, 0x8a867d)));
    expect(rgb(protoColor(THREE, "rgb(138, 134, 125)"))).toEqual(rgb(protoColor(THREE, 0x8a867d)));
  });
});
