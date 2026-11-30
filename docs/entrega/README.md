# Relatório e diagramas editáveis

Preparado em 29/11/2026, a partir do enunciado e das evidências locais até `b947531`. Não foram reexecutados testes da aplicação, carga, instalação em clone limpo ou ensaio nesta tarefa.

## Arquivos

- [Relatório em PDF](../relatorio/relatorio.pdf): 10 páginas A4, incluindo capa e conclusões, com os nomes da dupla, requisitos, arquitetura, dados, consistência, testes, oito rodadas de carga e limites.
- [Texto editável do relatório](../relatorio/relatorio.md).
- [Apresentação e demonstração passo a passo](../../README.md#demonstração-passo-a-passo), centralizadas no README principal.
- Fontes editáveis draw.io: [arquitetura](arquitetura.drawio), [dados](dados.drawio) e [envio](envio.drawio), com conectores vinculados às caixas. A arquitetura usa uma caixa por container, identificada por símbolo Docker vetorial, com Auth/Chat separados por réplica, um único PostgreSQL e `migrate` temporário. As conexões são vinculadas aos grupos quando valem para ambas as réplicas, evitando linhas sobrepostas. O SVG do símbolo está embutido no `.drawio` e é reutilizado pelo renderizador, sem download externo.
- Diagramas didáticos editáveis: [tabelas PostgreSQL](postgres.drawio) e [propagação via Redis](redis.drawio), com exportações SVG e PNG usadas no README. O gráfico de latência resume as três repetições mínimas pela mediana dos p95 e mostra o par intenso individualmente, sem traços de faixa acima das barras. Os dados das oito execuções foram preservados na tabela do relatório. O primeiro deriva das migrações de negócio; não é uma captura de DBeaver nem de dados reais.
- Exportações SVG nesta pasta: arquitetura, dados, envio, PostgreSQL, Redis e latências. São vetoriais, têm fundo branco explícito para leitura em temas escuros e podem ser usadas em slides futuros.

A apresentação acompanha as seções do README: funcionalidades, arquitetura, tecnologias, instalação, demonstração e resultados. O roteiro separado em Markdown/PDF foi removido; o relatório acadêmico e os diagramas editáveis foram preservados. A duração da apresentação deve ser confirmada com a professora.

## Formatação e fontes

A referência visual foi `main:main.tex` e a capa de `main:main.pdf` no repositório local `TCC`, consultados por `git show`, sem checkout ou alteração naquele repositório. Foram aproveitados A4, Times New Roman 12 pt, margens esquerda/superior de 3 cm e direita/inferior de 2 cm, capa institucional e paginação à esquerda. Tabelas e figuras usam fontes menores; o conteúdo pré-textual foi condensado para respeitar o limite de 10 páginas do enunciado. Não é uma declaração de conformidade integral com normas ABNT.

Os diagramas seguem o estilo de `main:figuras/diagramas/metodologia.pdf` e dos fontes draw.io da metodologia do TCC: Arial, caixas brancas/cinza, contorno escuro, setas pretas ortogonais e frames tracejados verdes/azuis. Destaques de persistência e recuperação usam os tons pastel do modelo. Os arquivos do TCC foram apenas consultados, sem alteração ou checkout.

Por pedido do usuário, o relatório não inclui seção de referências/rastreabilidade nem chamadas numéricas; somente a disponibilidade do código-fonte aparece ao final. A auditoria de carga é via histórico HTTP; não foi apresentada como contagem independente no PostgreSQL. O código-fonte é referenciado pela URL do remote existente. O acesso da avaliadora e a disponibilidade da implementação nessa URL precisam ser confirmados pela dupla. A publicação da branch foi autorizada pelo usuário após a revisão documental.

## Regeneração

Requer Python 3, `reportlab`, `pypdf` e os TTFs Times New Roman e Arial (regular, negrito e itálico). Com as dependências instaladas:

```sh
python3 docs/entrega/gerar_pdfs.py
```

No macOS o script usa `/System/Library/Fonts/Supplemental`. Em outro ambiente, informar `PDF_FONT_DIR` apontando para uma pasta com `Times New Roman.ttf`, `Times New Roman Bold.ttf` e `Times New Roman Italic.ttf`, além de `Arial.ttf`, `Arial Bold.ttf` e `Arial Italic.ttf`.

O script lê o Markdown do relatório, carrega a geometria e os estilos dos cinco `.drawio` por `diagramas.py`, exporta os SVGs e gera somente o PDF do relatório. O gráfico de latências permanece definido no gerador. A arquitetura no README usa PNG de 1600 pixels de largura, como o diagrama PostgreSQL, para ampliar a leitura. Para atualizar também os PNGs do README, use `python3 docs/entrega/gerar_pdfs.py --png`; essa opção requer `pdftoppm` (Poppler). Para mudar diagramas, editar os `.drawio` no diagrams.net e regenerar; o renderizador local cobre as caixas, textos, símbolos Docker embutidos e conectores usados nestes arquivos, não todos os recursos possíveis do aplicativo. Os comentários `<!-- pagebreak -->` delimitam páginas; uma alteração longa pode gerar páginas extras. O gerador exige exatamente 10 páginas no relatório para preservar o sumário e o limite. Não usa Git nem inicia serviços. Após qualquer edição, conferir a paginação e renderizar novamente para revisão visual.

## Verificação desta entrega

- Conferência dos números das oito rodadas em `result.json`, incluindo distinção entre contagem push e auditoria HTTP.
- Relatório com 10 páginas A4; nomes, seções, URL e métricas principais conferidos na preparação original.
- Centralização no README: links e âncoras conferidos; gerador validado com saída temporária de 10 páginas, sem recriar o roteiro. Naquela reorganização, relatório e fontes `.drawio` foram preservados byte a byte. Na revisão visual posterior, o diagrama de arquitetura e o relatório foram atualizados para separar cada container, mantendo 10 páginas.
- Páginas renderizadas com Poppler e revisadas visualmente; figuras vetoriais, fontes incorporadas e links no PDF.
- `git diff --check` sem erros.

A fase 6 permanece em andamento: ensaio, clone limpo atualizado, acesso da avaliadora e interpretação de disponibilidade ainda não foram concluídos por esta preparação documental.
