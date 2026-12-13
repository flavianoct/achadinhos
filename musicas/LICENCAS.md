# Licenças das músicas dos Reels

Os Reels, posts cruzados no Facebook e Shorts do YouTube são conteúdo comercial (link de afiliado). Por isso só entra música
que pode ser usada assim, sem pagar e sem pedir licença a ninguém.

## Batidão gerado em código (`src/batidao.ts`)

- O que é: funk, mandelão, brega funk, eletrofunk, piseiro, dembow, trap e rave criados nota por nota pelo próprio robô
  (ondas senoidais, quadradas e serra, ruído filtrado e envelopes calculados). Não usa gravação, sample, loop ou melodia de
  terceiros. Os ritmos são levadas genéricas de gênero (padrões de bateria não têm dono); as melodias são sorteadas pela semente.
- Dono: o próprio projeto (código do repositório). Uso comercial liberado, sem atribuição.
- Content ID: como não existe gravação igual em lugar nenhum, não há com o que o YouTube/Instagram casar o áudio.

## Faixas da pasta `musicas/`

- Geradas no Fenaky Music (fenaky.com) pela conta do dono do perfil, instrumentais; uso conforme os termos do Fenaky para essa conta.
- Arquivos: `forte-*.mp3` (batida forte, entram como "biblioteca" em `REEL_MUSICAS`) e `funk-leve`, `house-suave`, `pop-leve`
  (entram como "leve"). `forte-z2-*` é a segunda metade da mesma faixa e conta como a mesma música no rodízio.
- Faixa nova só entra aqui se vier de fonte com uso comercial liberado (gerada pela conta do projeto, CC0 ou licença
  royalty-free que permita uso comercial em redes sociais). Anote a fonte e a licença nesta lista ao adicionar.

## Efeitos (tique, whoosh, pop, ding)

- Sintetizados em código (`src/musica.ts`, `sintetizarEfeitos`). Mesma situação do batidão.
