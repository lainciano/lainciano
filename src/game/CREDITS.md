# Créditos de código de terceiros (jogo)

O render de alta fidelidade do jogo foi escrito aqui, em TypeScript, com técnicas aprendidas ou derivadas das obras abaixo. Nenhum arquivo foi copiado.

## room-at-dawn ("6:51"), de Leon Lin

Origem do desenho do traçador de caminhos do assador (`render/bake/`: amostragem direta com MIS, portais), e, nas tarefas seguintes, do remendo de material e da cadeia de quadro.

```
MIT License

Copyright (c) 2026 Leon Lin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## three-mesh-bvh, de Garrett Johnson

Usado só pelo assador (dependência de desenvolvimento; nunca entra no pacote do jogo).

```
MIT License

Copyright (c) 2018 Garrett Johnson

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

Também da mesma obra: a curva de tom de Uchimura com a mistura por luminância e por canal (`render/tone.ts`), a oclusão de contato com borrão que respeita profundidade e o brilho em pirâmide (`render/look.glsl.ts`).

## Fios do pelo do Vigia: "Hair Alphas For Days", de OwlishMedia (CC0 1.0)

Exceção de imagem CC0 de terceiros autorizada pelo dono em 07/12/2026 (frente F4, pelo do Vigia). CC0 não exige atribuição; a nota existe por transparência.

- Origem: https://opengameart.org/content/hair-alphas-for-days (licença CC0 conferida na página em 07/12/2026).
- Arquivos usados: `hair04.png`, `hair01.png`, `hair07.png` e `hair16.png` (2048×2048, RGBA); `hair02.png`, `hair10.png` e `hair13.png` foram baixados para avaliação e não entraram.
- Processamento (ImageMagick): só o canal de transparência, cada um reduzido a 512×512 (`hair16` recortado no conteúdo antes) e montados numa folha 2×2 em tons de cinza de 8 bits: `public/game/vigia/pelo-mechas.png` (1024×1024). A cor, o penteado, a onda e a luz do pelo são do código (`src/game/layers/antessala/pieces/vigia/`).
