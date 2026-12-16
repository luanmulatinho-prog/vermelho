# Vermelho como a Lua

Jogo de dedução social (no estilo Cidade Dorme / Máfia / Lobisomem) com salas online.

## Arquivos

- `index.html`: o jogo (cliente)
- `server.js`: servidor das salas (Node.js, sem dependências)
- `package.json`: diz ao Render como iniciar o servidor

Os três precisam ficar na raiz do repositório.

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
2. O anfitrião passa o código de 4 letras, define quantos papéis de **Máfia** (1 a 6) e **Neutro** (0 a 4) entram (a **Cidade** é o restante) e toca em **Iniciar Partida**.
3. A partida usa a mesma praça do Modo Teste. Cada um constrói a sua casa, escolhe o personagem e toca em **Cai a Noite** (depois de 2 minutos a partida começa sozinha).
4. Noite de 60 s, 15 s de informações secretas e dia de 30 s por jogador vivo. De dia, mais de um terço dos vivos pode levar alguém a julgamento (até 3 por dia): 30 s de defesa e até 30 s de votação.
5. O botão 💬 abre o chat e as suas informações secretas; a Máfia tem um chat próprio.
6. Todos os papéis do Modo Teste existem online. O papel de quem morre só aparece no fim da partida.

São de 4 a 16 jogadores. A Sala de Teste continua disponível para jogar contra jogadores fictícios.

## Licença

Defina uma licença antes de tornar o repositório público.
