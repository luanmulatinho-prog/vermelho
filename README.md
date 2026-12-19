# Vermelho como a Lua

Jogo de dedução social (no estilo Cidade Dorme / Máfia / Lobisomem) com salas online.

## Arquivos

- `index.html`: o jogo (cliente)
- `regras.js`: regras usadas pelo jogo e pelo servidor (composições, sorteio, noite e vitória)
- `server.js`: servidor das salas (Node.js, sem dependências)
- `package.json`: diz ao Render como iniciar o servidor

Os quatro precisam ficar na raiz do repositório.

## Rodar no computador

```
npm start
```

Abra `http://localhost:3000`.

## Publicar no Render

1. **New → Web Service** e escolha o repositório.
2. **Language:** `Node` (não use Docker).
3. **Branch:** `main`.
4. **Build Command:** `npm install`
5. **Start Command:** `npm start`
6. **Instance Type:** Free.

Passe o endereço `https://NOME.onrender.com` para os amigos. No plano gratuito o servidor "dorme" depois de um tempo parado, então a primeira conexão pode levar cerca de 1 minuto.

## Como jogar online

1. Cada pessoa abre o endereço, escolhe um nome e toca em **Criar Sala** ou **Entrar em uma Sala**.
2. O anfitrião passa o código de 4 letras, escolhe o modo e toca em **Iniciar Partida**.
3. Antes do sorteio, um jogador aleatório vê a **Estrela Cadente** e pode pedir a lealdade e o papel, ou passar adiante (45 s).
4. A partida usa a mesma praça do Modo Teste. Cada um constrói a sua casa, escolhe o personagem e toca em **Cai a Noite** (depois de 2 minutos a partida começa sozinha).
5. Noite de 60 s, 15 s de informações secretas e dia de 30 s por jogador vivo. De dia, mais de um terço dos vivos pode levar alguém a julgamento (até 3 por dia): 30 s de defesa e até 30 s de votação.
6. O botão 💬 abre o chat e as suas informações secretas; a Máfia tem um chat próprio.

## Modos

- **Clássico (6 a 16 jogadores):** a composição é sorteada em segredo entre as variações de cada número de jogadores.
- **Customizável (4 a 16):** o anfitrião define Máfia (1 a 6) e Neutros (0 a 4), liga e desliga papéis, decide se os outros veem as opções e se há Estrela Cadente.

## Vitória

- **Coringa:** ser enforcado em julgamento.
- **Xerife Corrupto:** matar com as suas balas o Chefão da Máfia (quem for o líder no momento do tiro) e um papel institucional da Cidade (Detetive, Prefeito, Xerife ou Carcereiro). Enquanto estiver vivo e com bala, a Máfia não vence por maioria.
- **Serial-Killer, Lobisomem ou Incendiário:** ser o único vivo. O Serial-Killer e o Incendiário também vencem se sobrarem só eles e o Chefão.
- **Cidade:** eliminar a Máfia e os assassinos neutros, ou passar 4 noites seguidas sem mortes.
- **Máfia:** igualar ou superar os demais, sem assassinos neutros vivos e sem a Cidade ter como eliminar um mafioso (Veterano com alerta, Carcereiro que ainda executa, Xerife com a bala, Juiz ou Prefeito com gente suficiente para um julgamento).

## Papéis novos

- **Xerife (Cidade, único, categoria Ataque):** uma bala, só de dia. O tiro mostra a todos o papel da vítima por 10 s e toca o toque de recolher na hora. Se matar alguém leal à Cidade, tem 70% de chance de se matar por culpa na noite seguinte. Vê os alvos da Máfia nas informações secretas e o Médico não o protege depois do tiro.
- **Xerife Corrupto (Neutro, único):** faz uma revista noturna em até 3 casas (descobre só se há o Chefão entre elas; cada casa revistada conta como uma visita) e tem duas balas, com a mesma mensagem do Xerife. Para o Espião, os dois aparecem como "Xerife, Xerife Corrupto".
- **Guarda-Costas (Cidade, único, categoria Proteção):** protege uma pessoa. Se o alvo for atacado, morre no lugar e leva o atacante (se não for imune). Lobisomem e fogo do Incendiário matam os dois. Se um Encapuzado visitar o alvo, o Guarda-Costas o mata sem morrer. O tiro do Veterano não conta como ataque.

Também mudou: o Serial-Killer não é mais imune à noite, e o Lobisomem aparece como leal à Cidade para o Detetive, exceto nas noites de lua cheia.

A Sala de Teste continua disponível para jogar contra jogadores fictícios (de 6 a 16).

## Licença

Defina uma licença antes de tornar o repositório público.
