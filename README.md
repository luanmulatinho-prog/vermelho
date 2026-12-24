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
- **Guarda-Costas (Cidade, único, categoria Proteção):** protege uma pessoa. Se o alvo for atacado, morre no lugar e leva o atacante (se não for imune). Lobisomem e fogo do Incendiário matam os dois. Mata o Encapuzado se um visitar o outro ou se os dois visitarem a mesma casa; o Encapuzado nunca o mata. O tiro do Veterano não conta como ataque.

## Papéis da última atualização

- **Arauto (Cidade, até 2):** de noite escolhe um alvo vivo e um papel e aperta **Apurar**; recebe "corresponde" ou "não corresponde" (um alvo incriminado inverte a resposta; o Chefão não é opção). É imune a chantagem: o Chantagista e o Arauto são avisados.
- **Juiz:** além de condenar sem votação (uma vez), toda noite pode dar **imunidade** a alguém (não a si). No dia seguinte, se essa pessoa for condenada pelos votos, é inocentada; o Juiz fica marcado para todos (⚖️, papel revelado) e o Médico não o protege mais. Se a pessoa não for condenada, nada é revelado.
- **Coronador (Cidade, único):** de dia disseca um corpo (um por dia) e descobre o papel de quem o matou (Mafioso, Carcereiro, Xerife, "enforcamento"…). De noite investiga alguém: é ou não o autor de algum corpo já dissecado. Autor = quem executou a morte (na Máfia, quem foi à casa).
- **Vidente (Cidade, único):** toda noite os astros mostram dois papéis sorteados entre os que começaram a partida (repetido aparece "x2"). De dia, uma vez por dia, **Ler a mão**: diz se a pessoa está entre esses dois papéis.
- **Amaldiçoado (Neutro, único):** de noite troca de papel com o alvo (o alvo vira o Amaldiçoado, sem saber de quem veio). Se o alvo for Neutro ou da Máfia, os dois morrem de Maldição. Quem receber a maldição pela segunda vez morre. Não pode escolher quem já se declarou Prefeito ou foi revelado como Juiz. Vence com o objetivo do papel que assumir.
- **Vigia:** quem foi bloqueado pela Acompanhante aparece como se não tivesse saído de casa, e não aparece como visitante.
- No catálogo de papéis a lista agora está em ordem alfabética.

Também mudou: o Serial-Killer não é mais imune à noite, e o Detetive responde Cidadão de bem (Cidade, Chefão e Lobisomem fora da lua cheia), Suspeito (demais Máfia, Neutros e incriminados) ou Assassino (quem já matou outro jogador).

A Sala de Teste continua disponível para jogar contra jogadores fictícios (de 6 a 16).

## Licença

Defina uma licença antes de tornar o repositório público.

## Balanceamento

- **Acompanhante:** não distrai outra Acompanhante; morre ao tentar distrair um Lobisomem na lua cheia; não bloqueia o ataque da Máfia contra ela mesma. Mafioso distraído ou preso: o Chefão age sozinho.
- **Carcereiro:** Chefão preso passa a escolha ao Mafioso e sobrevive à execução; presos não falam no chat da Máfia; a Máfia é avisada; o Veterano preso não fica em alerta; o Encapuzado que embosca a casa mata quem tentar visitar o preso; Lobisomem na lua cheia foge e mata o Carcereiro.
- **Coronador:** incriminados aparecem como culpados; o corpo diz sempre "Xerife"; a maldição não passa os corpos dissecados.
- **Autoria:** todos os atacantes de uma morte contam para o Coronador e o Detetive.
- **Guarda-Costas:** mata o Encapuzado se um visitar o outro ou se os dois visitarem a mesma casa (inclusive a de um preso, e quando o Encapuzado lidera o ataque da Máfia). O Encapuzado nunca o mata. Guarda-Costas distraído ou preso não mata ninguém, mas também não morre para o Encapuzado.

## Lobisomem

- **Uivar (de dia, uma vez por partida):** a noite cai na hora, com Lua Cheia. Todos leem "Um Lobisomem uivou, adiantando a próxima Lua Cheia.", sem saber quem foi. O ciclo das fases não muda.
- **Farejar (noites sem Lua Cheia):** descobre o papel de alguém com 50% de acerto; no erro, aparece outro papel. Conta como visita. Não pode farejar a mesma pessoa duas vezes.

## Incendiário

- Quem tem a casa molhada é avisado nas informações secretas: "Sua casa foi banhada em gasolina por um Incendiário."

## Modo Deus

O anfitrião escolhe quem é Deus (ele mesmo, por padrão). Deus não joga, escolhe a Estrela Cadente e os papéis (exato, só a lealdade ou aleatório) e observa papéis, chats e o relatório da noite. De 4 a 16 jogadores, além de Deus. Na Sala de Teste, os jogadores são fictícios e você avança as fases.

## Modo Caos

De 6 a 16 jogadores. Todos os papéis têm a mesma chance, respeitando o limite de cada um; não há Estrela Cadente. O sorteio é refeito se não sair ninguém da Máfia nem um papel que possa enfrentar a Cidade.

## Pistoleiro, Xerife e Xerife Corrupto

- **Pistoleiro:** desafia de dia e duela à noite (30s de defesa, 30s de ataque). Vence com 1, 2 ou 3 duelos (até 5, 10 ou 16 jogadores).
- **Xerife Corrupto:** um tiro por dia, acertando o papel do alvo; se errar, 70% de chance de morrer. Vence com 1, 2 ou 3 mortes.
- **Xerife:** duas balas.

## Duelo simplificado e marcações

Sem fase de defesa: 60s para acertar. Só um acerta, o outro morre; empate não mata e bloqueia o próximo desafio. Papéis revelados ganham um selo na casa. O Mafioso também inicia tiroteio. O mapa de dia é diferente do mapa da noite.

## Quedas

Quem cai no meio da partida mantém a vaga e volta automaticamente (ou pelo botão "Voltar à partida" ao reabrir o jogo no mesmo celular). O anfitrião escolhe pausar ou continuar. O botão Sair continua eliminando.
