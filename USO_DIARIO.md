# Fluxos de uso diário do WR Lava Rápido

## Gestão do catálogo implementada nesta revisão

Em Marketing → Catálogo de serviços, o proprietário pode cadastrar um serviço com nome, descrição, foto, preço sugerido e visibilidade pública, editar esses dados, buscar por nome, ocultar a divulgação e remover um tipo de serviço mediante confirmação.

O catálogo é o mesmo da Recepção. Ao selecionar um serviço com preço sugerido, esse valor preenche a entrada e pode ser ajustado pelo operador. Ocultar a divulgação não remove a opção da Recepção. Remover o tipo preserva os registros de atendimento, seus preços e nomes históricos. Serviços participantes de promoções ativas exigem editar ou desativar a promoção antes da remoção. Links públicos antigos continuam como cópias, exigindo compartilhar um novo link após as mudanças.

## Melhorias implementadas na revisão operacional

- O atendimento no Pátio permite corrigir o serviço e o valor antes do pagamento. Atendimentos já pagos são corrigidos pelo Caixa.
- O fechamento aceita pagamento dividido em várias formas. A soma precisa corresponder ao total. Somente as parcelas em Crédito e Débito sofrem taxa de 3%. Extratos, saldo anterior, relatórios e recibos utilizam a mesma composição.
- Gerenciar Lançamentos permite corrigir data, descrição, valor e pagamento de entradas e saídas. Corrigir o valor de um serviço também atualiza histórico, ranking e recibo. A data alterada é a financeira, mantendo a data em que o serviço foi realizado.
- Despesas recorrentes podem ser editadas, pausadas, retomadas e removidas mediante confirmação. Lançamentos já processados são preservados e podem ser corrigidos no Caixa.
- Gravações de atendimentos e processamento recorrente que envolvem várias chaves recuperam os valores anteriores quando uma gravação falha.
- Excluir um dos serviços de uma visita agrupada mantém a visita enquanto houver outro serviço da mesma visita.
- A mensagem da Mala direta é preservada ao alternar as seções de Marketing. Recarregar a aplicação ainda descarta esse rascunho não salvo em campanha.
- A correção de descrição em pagamentos antigos preserva a associação ao cliente quando ela pode ser identificada por placa ou pelos dados salvos.

## Próximos fluxos identificados

Esta lista é um planejamento de evolução. As funções abaixo ainda precisam ser implementadas ou ampliadas.

| Prioridade | Situação real | Evolução necessária |
| --- | --- | --- |
| Alta | O cliente pede lavagem, cera e higienização juntos | Vários itens de serviço dentro de um atendimento, com uma única visita, total e recibo. Atualmente o agrupamento usa referência manual em registros separados. |
| Implementado | O cliente paga parte em dinheiro e parte em PIX/cartão | Pagamento dividido no fechamento e na correção de lançamentos, com taxa somente sobre a parcela do cartão. |
| Alta | O cliente deixa sinal ou retira o carro para pagar depois | Valor recebido, saldo a receber, vencimento e baixa posterior, sem declarar quitação antecipadamente no recibo. |
| Parcialmente implementado | O operador erra preço, data ou meio de pagamento | Correção disponível no Pátio e no Caixa, com data da última edição. Uma trilha completa de versões e motivos fica como evolução. |
| Alta | O serviço é cancelado depois de o cliente pagar | Cancelamento com motivo, estorno vinculado e distinção entre apagar um erro e devolver dinheiro. |
| Alta | O proprietário quer conferir o banco | Conciliação por conta e meio de pagamento, incluindo prazo de recebimento de cartão e transferências. Hoje o saldo reúne todas as formas. |
| Alta | Cliente agenda um horário ou chega sem agendamento | Agenda, encaixes, previsão de entrega e capacidade por equipe, conectadas ao Pátio. |
| Média | O mesmo carro aparece sem placa e depois com placa | Identidade estável para cliente e veículo, independente do telefone, modelo e placa, com ferramenta de mesclar duplicados e preservar o histórico. |
| Média | O serviço muda de preço ou existe desconto negociado | Tabela de preços por porte do veículo, adicionais e desconto autorizado por atendimento, preservando o preço efetivamente cobrado. |
| Média | Faltam produtos para oferecer determinado serviço | Disponibilidade operacional separada da visibilidade pública e controle de insumos/estoque mínimo. |
| Média | A equipe precisa acompanhar o trabalho | Responsável por atendimento, horário de início/fim, observações e checklist de entrega. |
| Média | Um cliente corporativo leva vários veículos | Empresa/frota, responsável, condições comerciais e faturamento consolidado. |
| Média | O cliente quer lembrar de voltar ou parar de receber ofertas | Preferências de frequência, registro do pedido de descadastro e lista de retornos sugeridos para contato manual autorizado. |
| Parcialmente implementado | O operador troca de computador ou o navegador fica sem espaço | A restauração compara os totais de clientes, veículos no pátio e lançamentos antes da confirmação. Aviso de capacidade e cópias externas agendadas ficam como evolução. |
| Futura | O proprietário precisa usar vários aparelhos ao mesmo tempo | Sincronização autenticada com servidor. Depende de uma decisão explícita de evoluir a arquitetura atualmente offline. |

## Verificação desta revisão

Compilação, testes existentes e teste de navegação em 390 px. O fluxo do navegador cobriu cadastro de serviço, edição de preço, ocultação no link público, disponibilidade e preenchimento de preço na Recepção e remoção persistente após recarga.

## Orçamentos, fornecedores, fidelidade e notificações

Os módulos usam o mesmo banco local da aplicação. Os registros anteriores continuam no formato v2. A seção opcional `operations` inicia vazia ao gravar a primeira operação e entra nos backups completos. Não há migration manual ou servidor adicional.

- **Orçamentos** — selecione ou cadastre cliente e veículo, escolha serviços do catálogo ou preencha itens próprios. O orçamento guarda os preços e descrições da proposta. Confirme o status Enviado após enviar. Converter proposta aprovada cria um atendimento no pátio. O Caixa só recebe a entrada no fechamento do atendimento.
- **Fornecedores** — registre compras e datas de entrega na ficha. A ação Baixar no Caixa lança a despesa na data escolhida. Excluir essa saída reabre a compra para nova baixa. A lista filtrada pode ser exportada em CSV e PDF.
- **Fidelidade** — os clientes recebem cartão automático. A meta inicial é de 10 lavagens e cada atendimento elegível gera um crédito ao ser marcado como finalizado. Cartões novos começam zerados. A Recepção oferece a recompensa antes do registro. Cancelar o atendimento estorna sua pontuação ou devolve a recompensa resgatada. Alterações no programa preservam a meta e o benefício já conquistados. Ajustes excepcionais ficam no menu administrativo e registram Operador local, data e justificativa.
- **Notificações** — os prazos são verificados ao abrir o aplicativo, quando os dados mudam e a cada minuto enquanto estiver aberto. Configure categorias, antecedência, dados da empresa e modelos de WhatsApp na central. O compartilhamento de arquivos usa o recurso nativo quando disponível. Em outros dispositivos, baixe e anexe o arquivo no WhatsApp. Para impressão, abra o PDF e use o comando de impressão do visualizador.

A arquitetura atual funciona por navegador, sem perfis autenticados, estoque, agenda ou envio automático de mensagens. A identificação digitada no ajuste de fidelidade serve para auditoria local. Estabelecer permissões reais por perfil exige autenticação e validação em servidor.

## Preenchimento rápido de orçamentos e compras

- Procure o cliente pelo nome, telefone, CPF/CNPJ, placa ou modelo. Um veículo único é selecionado automaticamente. Para clientes com vários veículos, a lista mostra somente os vinculados. O cadastro rápido já volta com o cliente ou o veículo selecionado.
- Altere dados da proposta no próprio orçamento. Use **Atualizar cadastro** para gravar uma mudança que deve valer nos próximos orçamentos. Os orçamentos salvos guardam os dados e preços da emissão. A validade inicial é de sete dias e pode ser configurada.
- No catálogo de Marketing, categoria e tempo estimado são opcionais. A Recepção e os Orçamentos reaproveitam os campos cadastrados. Quando falta preço, o operador preenche o valor.
- Na ficha do fornecedor, a busca reúne os produtos informados no cadastro e nas compras anteriores. Compras com preço unitário registrado sugerem o último valor e a unidade. Confira a quantidade, o total e a data antes de lançar. A saída continua sendo criada na baixa no Caixa.
- Os campos novos são opcionais e entram nos backups existentes. Não há migração manual. O sistema continua sem controle de estoque, tabela de preço por porte ou autenticação de operadores.
