# Dados da TACO

Fonte: Tabela Brasileira de Composição de Alimentos (TACO), 4ª edição, NEPA/UNICAMP — reprodução permitida citando a fonte.

Os arquivos `food.csv`, `categories.csv` e `nutrients.csv` vêm do repositório
[raulfdm/taco-api](https://github.com/raulfdm/taco-api) (código sob licença MIT), pasta `references/csv/`,
commit `06e466ad2f3d76064b587808b1804564b2c40f67`. Foram copiados sem nenhuma alteração.

Os valores já vêm normalizados na origem: `NA` e `*` viram vazio, `Tr` vira 0.

Os arquivos usam quebra de linha CRLF e `categories.csv` não termina com quebra de linha;
`.gitattributes` (`data/taco/*.csv -text`) impede que o git normalize esses bytes.

`emoji.csv` não vem dessa origem. O resolvedor em `packages/domain/src/emoji` escolhe o emoji, e o arquivo versionado é o que o seed grava no banco. `taco:emoji` só acrescenta alimento sem linha. A planilha foi recriada em 2026-12-05 (`89b12b6`): 593 alimentos e 82 emojis.
