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
- **Serial-Killer, Lobisomem ou Incendiário:** ser o único vivo. O Serial-Killer e o Incendiário também vencem se sobrarem só eles e o Chefão.
- **Cidade:** eliminar a Máfia e os assassinos neutros, ou passar 4 noites seguidas sem mortes.
- **Máfia:** igualar ou superar os demais, sem assassinos neutros vivos e sem a Cidade ter como eliminar um mafioso (Veterano com alerta, Carcereiro que ainda executa, Juiz ou Prefeito com gente suficiente para um julgamento).

A Sala de Teste continua disponível para jogar contra jogadores fictícios (de 6 a 16).

## Licença

Defina uma licença antes de tornar o repositório público.
