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
3. A partida roda no servidor: noite de 60 s (ações, chat da Máfia e do Carcereiro), 15 s de informações secretas e dia de 30 s por jogador vivo (chat público e votação). O dia termina antes se todos os vivos votarem.
4. Todos os papéis do Modo Teste existem online. Quem morre não tem o papel revelado até o fim da partida (só a Máfia se conhece, o Prefeito declarado e o que o Médium descobrir).

São de 4 a 16 jogadores. A Sala de Teste continua disponível para jogar contra jogadores fictícios.

## Licença

Defina uma licença antes de tornar o repositório público.
