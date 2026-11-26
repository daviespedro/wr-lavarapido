# Marketing e Fidelização

O módulo acrescenta a rota `/marketing` ao React/Vite existente. Reutiliza clientes, veículos, serviços e atendimentos. Conforme a escolha feita nesta implementação, mantém a persistência offline, sem backend, autenticação nova ou APIs pagas.

## Utilização

1. Em **Marketing → Catálogo de serviços**, use **Novo serviço** para cadastrar nome, descrição, preço e foto. Use **Editar**, **Ocultar do catálogo** ou **Remover** para gerenciar os serviços. JPG, PNG e WebP de até 8 MB são reduzidos no navegador e guardados no catálogo existente. A ocultação vale para a divulgação pública, mantendo o serviço disponível na Recepção. Links novos incluem apenas os serviços visíveis. A remoção exige desativar promoções ativas vinculadas e preserva os atendimentos antigos.
2. Em **Promoções**, escolha serviços, preço promocional ou desconto percentual, dias da semana e datas opcionais. Sem data final, a oferta se repete semanalmente. Sobreposições ativas do mesmo serviço são bloqueadas. Desative ofertas antes de remover ou alterar serviços de forma incompatível.
3. Registre a autorização para mensagens promocionais no perfil do cliente ou no cadastro manual. A opção começa desmarcada. A revogação impede novos compartilhamentos individuais para esse contato.
4. No **Ranking** ou na **Segmentação**, escolha o período, os filtros e os clientes autorizados. Os mínimos de frequência, visitas e gasto VIP, maior gasto e inatividade são configuráveis.
5. Clique em **Preparar divulgação**. Selecione a promoção, gere e personalize a mensagem, copie para listas de transmissão do WhatsApp Business ou use o link oficial de compartilhamento. **Baixar arte PNG** gera uma peça de 1080 × 1350 com a marca do estabelecimento. Em ofertas com mais de quatro serviços, escolha a página para baixar cada PNG numerado.
6. Nomeie e crie a campanha. No histórico, abra uma conversa por vez, confirme pessoalmente o envio no WhatsApp e depois marque como enviado. É possível desfazer a marcação e reutilizar mensagens anteriores. Abrir uma conversa não altera o controle de envio.

## Catálogo público por cópia

O endereço `/catalogo#...` contém exclusivamente serviços e promoções. A página pública não acessa o Local Storage administrativo. Os preços são calculados usando `America/Sao_Paulo`, com atualização a cada 30 segundos e conforme o relógio do dispositivo.

O link é uma cópia. Alterações posteriores de preço, foto, datas ou ativação exigem compartilhar um novo link. As fotos padrão usam referências curtas. Fotos personalizadas são incluídas por padrão. Para encurtar uma cópia, desmarque **Incluir fotos personalizadas no link**. A mesma opção vale para o link usado ao gerar uma mensagem na mala direta.

Os descontos são apresentados na divulgação e no catálogo. O valor cobrado na Recepção continua sendo informado pelo operador.

## Ranking e visitas

Frequência e gastos consideram somente atendimentos finalizados e pagamentos antigos vinculados a serviços identificáveis. Entradas manuais do Caixa não contam como serviços. O gasto representa o preço cobrado do cliente, antes da taxa de cartão do estabelecimento.

Na Recepção, a referência opcional **Agrupar na mesma visita** permite usar o mesmo código nos serviços da mesma visita. Referências iguais no mesmo dia e cliente contam como uma visita. Atendimentos antigos sem referência contam individualmente, pois não existe informação confiável para agrupá-los.

O ticket médio divide gasto por visitas do período filtrado. Primeiro e último atendimento e dias sem retorno consideram todo o histórico. O segmento de clientes novos considera o primeiro atendimento concluído nos últimos 30 dias. Cadastros sem serviço concluído têm frequência e gastos zerados.

## Persistência e privacidade

- `wr_tipos_servicos` mantém o catálogo e recebe os campos opcionais `description` e `photo`. Preços continuam em `suggestedAmount`, em centavos.
- `wr_marketing:v1` contém promoções, campanhas, autorizações com data e hora e critérios de fidelização.
- Atendimentos recebem `visitId` opcional. Os formatos antigos continuam aceitos.
- O backup completo inclui fotos, campanhas e autorizações. A importação valida também os dados de Marketing.
- Autorizações nunca são presumidas. Contatos sem autorização atual não podem ser selecionados para campanhas nem receber novos links individuais pela interface.
- O histórico de campanhas guarda nomes e telefones dos contatos selecionados, com status manual de envio. Não há métricas de entrega ou leitura.
- O sistema existente não possui autenticação. O uso administrativo permanece local no navegador, sem proteção por login ou validação em servidor. Isso corresponde à decisão de manter a arquitetura offline.
- O armazenamento continua limitado à capacidade do Local Storage do navegador, sem sincronização entre dispositivos.
- Ao alterar o telefone do cliente, registre novamente a autorização para o novo número. Campanhas antigas preservam o telefone utilizado na época.

## Arquivos e verificação

As regras ficam em `src/lib/marketing.ts`, as rotinas de mídia em `src/lib/marketing-media.ts`, as páginas em `src/pages/Marketing.tsx` e `src/pages/PublicCatalog.tsx` e os painéis em `src/components/marketing/`. Store, cadastro, perfil, Recepção, navegação, estilos e worker offline receberam as integrações.

Arquivos criados

- `src/lib/marketing.ts`
- `src/lib/marketing-media.ts`
- `src/pages/Marketing.tsx`
- `src/pages/PublicCatalog.tsx`
- `src/components/CatalogCards.tsx`
- `src/components/marketing/CatalogEditor.tsx`
- `src/components/marketing/Promotions.tsx`
- `src/components/marketing/CustomerAudience.tsx`
- `src/components/marketing/Mailing.tsx`
- `src/components/marketing/ConsentControl.tsx`
- `tests/marketing.test.ts`
- `MARKETING.md`

Arquivos modificados

- `src/App.tsx`, `src/main.tsx` e `src/lib/navigation.ts`
- `src/lib/store.ts`, `src/lib/types.ts`, `src/lib/database.ts` e `src/lib/business.ts`
- `src/components/Layout.tsx`, `src/components/ClientProfile.tsx` e `src/components/NewClientDialog.tsx`
- `src/pages/Reception.tsx`, `src/styles.css` e `scripts/offline-worker.js`

Execute `npm test` e `npm run build`. Para testar no navegador, rode `npm run preview`. A recarga offline fica disponível depois da primeira instalação do worker.

Os testes cobrem São Paulo na passagem de meia-noite, promoções semanais, conflitos, agrupamento de visitas, dados públicos, persistência e restauração de backup. As verificações antigas de Caixa, serviços e cadastros continuam incluídas.
