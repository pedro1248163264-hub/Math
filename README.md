# Mental Math

Aplicativo local de treino de cálculo mental. Abra `index.html` no navegador: não há conta nem servidor, e os dados ficam no `localStorage`. O PWA mantém os recursos do app em cache para uso offline; as fontes do Google Fonts podem precisar da primeira conexão para serem armazenadas.

## Evolução do app

- **v1 — sorteio de contas:** escolhia exercícios entre famílias de operações e ajustava a dificuldade com limites fixos.
- **v2 — trilhas e sessões:** organizou o conteúdo em níveis com metas de tempo, adaptação gradual, rodadas e conquistas.
- **v3 — mapa de habilidades:** mantém as trilhas e recompensas da v2, mas mede fluência e capacidade separadamente por habilidade. A seleção considera revisões, pré-requisitos e diversidade; exercícios têm contratos verificáveis, histórico analítico e feedback explicativo. XP e níveis continuam como recompensas, não como medida de domínio.

## Conteúdo

Há 14 trilhas. Soma (14 níveis), Subtração (13), Multiplicação (14), Divisão (12), Porcentagem (6), Decimais (6), Frações (13), Expressões (15), Equações (12), Comparações (11), Base 10 (8), Unidades (9), Potências e raízes (9) e Razões e proporções (6). As quatro operações básicas começam ativas; as demais podem ser ativadas na aba **Trilhas**.

As trilhas vão de operações e equivalências a expressões, equações, medidas e proporcionalidade. Cada nível define a forma e os limites matemáticos dos exercícios. Frações, Equações, Comparações e Potências e raízes terminam em níveis de **desafio mestre**: quem já havia concluído a trilha reabre no primeiro nível novo, com as estrelas antigas preservadas. O **Modo livre** permite escolher qualquer trilha e nível sem afetar o progresso adaptativo.

## Progresso e seleção

O mapa registra dois eixos independentes:

- **Fluência:** precisão e tempo cognitivo em relação ao prazo de referência.
- **Capacidade:** desempenho em exercícios de maior complexidade, confirmado em itens variados e sessões distintas.

Estrelas e níveis de versões anteriores são preservados como evidência provisória; não confirmam automaticamente nenhum dos eixos. Habilidades sem perfil começam com seis itens diagnósticos: três de fluência e três de capacidade. Os quatro primeiros são prática direta. Depois, o app favorece a alternância entre habilidades relacionadas.

Quando existem alternativas e não há foco explícito, uma habilidade ocupa até 40% das vagas da sessão e não aparece em mais de duas questões seguidas. Revisões vencidas são priorizadas sem exceder o orçamento escolhido (12, 20 ou 32 itens). Se os limites impedirem completar o orçamento, a sessão pode terminar menor. Treino focado é uma exceção explícita.

Pesos de seleção configurados no código: base 1; fraqueza 1,2; revisão vencida 0,8; lacuna de pré-requisito 0,7; foco 1,5; habilidade relacionada 0,6. Com menos de oito tentativas válidas, a fraqueza usa 0,5. Os prazos e metas ainda não são calibrados para uma população; essa calibração exige evidência de uso real.

Erros e timeouts são registrados sem apagar conquistas. Prováveis lapsos de digitação aparecem com confiança baixa e não reduzem a estimativa de fluência. O feedback reconhece com alta confiança transporte omitido e simplificação incompleta; outros erros permanecem não classificados.

## Modo sequência

Treino de somar de cabeça enquanto a conta passa (estilo *flash anzan*): os números aparecem **um de cada vez** e somem — ou são lidos em voz alta, na opção **Ouvir** — e a pessoa digita o total no fim. É o que as trilhas normais não cobram: aqui o difícil é manter e atualizar um total, e o ritmo é imposto pelo próprio exercício.

- **Trilha própria de 20 níveis.** Cada nível combina quantos números (3 a 15), quantos dígitos cada um (1 a 3) e quanto tempo cada número fica na tela (de 2,4 s a 0,7 s). A partir do nível 8 entram subtrações (o número subtraído aparece com `−`; o total corrente nunca fica negativo).
- **Rodada = 10 sequências; passa com 7 acertos.** Estrelas: 7–8 acertos = 1★, 9 = 2★, 10 = 3★; guarda-se a melhor. O nível seguinte abre quando o anterior tem pelo menos 1★ (sem pular níveis). Errar nunca tira estrela, recorde nem nível aberto, e passar o último nível conclui a trilha.
- **Depois de um erro** a tela mostra a resposta certa e a sequência inteira (`47 + 23 − 18`) para conferir onde o total saiu do caminho.
- **Sair no meio não grava nada**; só rodada completa grava. Se o app for escondido durante a exibição, a sequência recomeça (a mesma) ao voltar.
- **Independente das trilhas adaptativas.** O tempo de rodada conta para o relógio do dia e para a meta por tempo (com o bônus de XP ao batê-la); fora isso, não gera XP, não conta como conta feita, não entra no histórico, no log nem no sorteio de contas (`Engine`/`Coach`). O único estado salvo é `Store.data.seq`, e o relatório para IA ganha uma seção própria depois da primeira rodada.
- **Código:** a lógica pura (tabela de níveis, gerador, estrelas, desbloqueio) está em `assets/js/06c-sequence-engine.js` (`SeqCore`); a tela e o fluxo da rodada, em `assets/js/14d-sequence-mode.js` (`SequenceMode`), que reaproveita a tela de treino e o teclado como o Modo livre. Para mexer na dificuldade, edite `SEQ_LEVELS`.
- **Ideia para depois:** entrar no sorteador de trilhas (hoje de propósito fora), o que exigiria um `skillId` próprio no catálogo (`06a`) e migração em `07-storage.js`.

## Dados e benchmark

O armazenamento principal usa `calcrapido_db_v3`. A migração preserva o histórico legado, o progresso e as estrelas. Estados de habilidade ficam independentes de a trilha estar ativa. O histórico analítico guarda até 1.500 tentativas adaptativas com habilidade, eixo, família, tags, versão, dificuldade, prazo, tempos cognitivo/total/motor, resultado e revisão.

O CSV inclui tentativas adaptativas; o JSON preserva o estado completo. O relatório para IA resume sessões e métricas. O Modo livre não mistura resultados com o progresso adaptativo.

O benchmark usa protocolo **v4**, banco de âncoras **v1** e gerador **v2**. Cada âncora inclui uma tentativa de fluência e duas de capacidade. Comparações só ocorrem entre versões compatíveis e consideram precisão junto com tempo. Resultados interrompidos são guardados como parciais, fora das comparações.

## Código e execução

O app usa scripts clássicos carregados por dependência em `index.html`, sem bundler ou servidor. `sw.js` lista os recursos offline; sua versão de cache deve ser incrementada quando esses recursos mudarem.

```sh
node run-tests.js
# equivalente: node tests/run-tests.js
```

A suíte verifica os geradores das 14 trilhas, contratos reproduzíveis, migrações, seleção, políticas dos dois eixos, tentativas, benchmark e sessões. Layout, teclado e TTS reais precisam de verificação manual no navegador.
