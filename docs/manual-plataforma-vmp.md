# Manual de Utilização da Plataforma VMP WireGuard

Versão: 1.0  
Data: 05/06/2026

## 1. Objetivo da plataforma

A plataforma VMP WireGuard permite gerir servidores WireGuard, redes, grupos, peers, utilizadores, permissões, tarefas de agent, métricas operacionais, sessões ativas e logs de auditoria.

O objetivo principal é centralizar a operação de VPN WireGuard numa consola web auditável, com separação de permissões por perfil e com sincronização automática entre a API e os servidores através do agent.

## 2. Perfis de acesso

### 2.1 Administrador

O administrador tem acesso total à plataforma.

Pode:

- consultar o dashboard global;
- criar, editar e remover servidores;
- gerar e descarregar pacotes de instalação do agent;
- regenerar o segredo do agent;
- criar, editar, ativar, desativar e remover redes WireGuard;
- atribuir managers a redes;
- criar, editar e remover grupos;
- gerir utilizadores;
- gerir peers;
- consultar sessões ativas;
- consultar logs de auditoria;
- consultar e reexecutar tarefas do agent;
- alterar definições globais;
- editar o próprio perfil.

### 2.2 Gestor

O gestor tem acesso apenas às redes onde foi explicitamente atribuído como manager.

Pode:

- consultar o dashboard das suas redes;
- consultar redes atribuídas;
- gerir grupos dentro das redes atribuídas;
- gerir membros dos grupos;
- gerir peers conforme as permissões da rede/grupo;
- consultar métricas agregadas das redes que gere;
- editar o próprio perfil.

O gestor não pode criar servidores, alterar definições globais, consultar logs globais nem gerir todos os utilizadores da plataforma.

### 2.3 Utilizador comum

O utilizador comum tem acesso apenas à sua própria área.

Pode:

- consultar o dashboard com as suas próprias métricas;
- ver os peers de que é proprietário;
- editar alguns dados dos seus peers, conforme permitido;
- apagar os seus peers;
- regenerar/alterar chaves quando disponível;
- editar o próprio perfil.

O utilizador comum não pode criar novos peers, criar redes, criar grupos, gerir servidores ou consultar dados globais.

## 3. Login e sessão

### 3.1 Entrar na plataforma

Página: `Login`

Campos:

- Email: endereço de email do utilizador.
- Password: palavra-passe do utilizador.

Comportamento esperado:

- Se as credenciais forem válidas e o utilizador estiver ativo, a plataforma inicia sessão.
- Se as credenciais forem inválidas, é apresentada mensagem de erro.
- Se o utilizador estiver inativo ou pendente, o login é recusado.

### 3.2 Validade da sessão

Na configuração atual de exemplo, o token de autenticação é válido por 1 dia. A duração pode ser alterada no backend através de `JWT_EXPIRES_IN`.

Além disso, existe expiração por inatividade:

- se o utilizador estiver inativo durante 15 minutos, a sessão expira;
- sessões expiradas ou inativas deixam de aparecer como online;
- uma nova atividade válida renova o momento de atividade da sessão.

### 3.3 Indicador de utilizador no topo

No topo da consola aparece:

- nome do utilizador autenticado;
- perfil de acesso;
- IP de origem;
- indicação de segurança da origem.

Estados possíveis:

- Seguro: o IP detetado pertence a uma rede WireGuard configurada.
- Seguro via servidor: o IP público de origem coincide com o IP resolvido de um servidor ativo, útil quando o utilizador acede ao painel através de full tunnel.
- Sem indicação de seguro: origem pública normal ou não reconhecida.

## 4. Navegação principal

Ordem do menu:

1. Dashboard
2. Servidores
3. Redes
4. Grupos
5. Peers
6. Utilizadores
7. Tarefas
8. Logs
9. Definições
10. O meu perfil

A navegação lateral ocupa apenas a altura necessária para os itens do menu. A área central mantém altura mínima alinhada com a sidebar, e o footer acompanha apenas o conteúdo central.

## 5. Dashboard

Página: `Dashboard`

O dashboard apresenta informação diferente conforme o perfil do utilizador.

### 5.1 Dashboard do administrador

Mostra métricas globais:

- Servidores online: número de servidores online face ao total filtrado.
- Peers online: número de peers com handshake recente face ao total.
- CPU média: média de utilização de CPU dos servidores visíveis.
- RAM média: média de utilização de RAM dos servidores visíveis.
- Largura de banda: taxa atual agregada RX/TX dos servidores.

Também apresenta:

- Peers online, até 3 por defeito, ordenados por tráfego.
- Top 3 tráfego por peer.
- Sessões ativas na plataforma.
- Estado dos servidores.

Filtros disponíveis:

- Status do servidor: todos, online, offline ou degraded.
- Servidor específico.

Tabela de estado dos servidores:

- Servidor: nome e endpoint.
- Agent: estado atual do agent.
- CPU, RAM e Disco.
- Peers online/total.
- RX/TX total.
- Largura de banda atual.
- Uptime.
- Último sync.

### 5.2 Dashboard do gestor

Mostra dados apenas das redes atribuídas ao gestor:

- número de redes atribuídas;
- número de grupos;
- peers ativos;
- tráfego agregado;
- estatísticas por rede;
- top utilizadores por tráfego em cada rede.

### 5.3 Dashboard do utilizador

Mostra apenas dados do próprio utilizador:

- número total de peers próprios;
- peers online;
- tráfego recebido;
- tráfego enviado;
- peers online do utilizador;
- top tráfego dos peers do utilizador.

## 6. Servidores

Página: `Servidores`  
Perfil: administrador

Esta página permite gerir os servidores WireGuard onde o agent pode executar tarefas.

### 6.1 Tabela de servidores

Campos apresentados:

- ID: identificador interno do servidor.
- Servidor: nome configurado.
- Endpoint: hostname ou IP usado pelos peers para ligar.
- Redes: número de redes associadas ao servidor.
- Peers: peers online/total reportados pelo agent.
- RX/TX total: tráfego total reportado pelo WireGuard no servidor.
- Agent: estado do agent.
- Largura de banda: taxa atual de RX/TX.
- Última vez online: último momento em que o agent sincronizou.
- Ações: descarregar pacote, regenerar segredo e remover.

### 6.2 Criar servidor

Campos:

- Nome do servidor: nome identificável para a consola.
- Endereço IP ou hostname: endpoint público do servidor.

Comportamento esperado:

- Ao criar, a plataforma gera um segredo de agent.
- O segredo é mostrado uma única vez.
- Deve ser descarregado o pacote de instalação do agent ou copiado o segredo.

### 6.3 Pacote do agent

O pacote contém os ficheiros necessários para instalar ou atualizar o agent no servidor.

O agent:

- autentica-se na API com o segredo;
- envia métricas periódicas;
- recebe tarefas pendentes;
- aplica configurações WireGuard;
- reporta sucesso ou falha.

### 6.4 Regenerar segredo do agent

Esta ação invalida o segredo anterior.

Depois de regenerar:

- o novo segredo deve ser aplicado no servidor;
- se o servidor continuar com o segredo antigo, o agent deixa de autenticar.

## 7. Redes WireGuard

Página: `Redes`  
Perfis: administrador, gestor com permissões

Uma rede representa uma interface WireGuard num servidor, por exemplo `wg0`.

### 7.1 Campos da rede

- Servidor: servidor onde a interface será criada.
- Nome: nome amigável da rede.
- Interface: nome da interface WireGuard, por exemplo `wg0`.
- CIDR: rede interna, por exemplo `10.20.10.0/24`.
- IP do servidor: IP da interface WireGuard no servidor, por exemplo `10.20.10.1`.
- Porta: porta UDP de escuta, por exemplo `51820`.
- Chave pública: chave pública da interface WireGuard.
- DNS: DNS entregue aos peers, se aplicável.
- MTU: valor MTU opcional.

### 7.2 Regras e validações

- O IP do servidor deve estar dentro do CIDR.
- Não devem existir CIDRs sobrepostos no mesmo servidor.
- A interface deve ser única por servidor.
- A porta deve ser única por servidor.
- Managers não podem alterar campos estruturais bloqueados.

### 7.3 Criar rede

Ao criar uma rede:

- a API cria o registo;
- é gerada uma task `CREATE_NETWORK`;
- o agent instala a configuração em `/etc/wireguard`;
- o WireGuard é ativado;
- a task fica marcada como sucesso ou falha.

### 7.4 Ativar e desativar rede

Ativar:

- cria uma task para iniciar a interface;
- abre/aplica regras necessárias no servidor;
- atualiza o estado da rede se o agent confirmar sucesso.

Desativar:

- cria uma task para parar a interface;
- remove ou limpa regras associadas conforme suportado;
- impede operação normal dos peers dessa rede.

### 7.5 Managers da rede

Administradores podem atribuir utilizadores com perfil manager a uma rede.

O manager passa a poder gerir elementos dentro dessa rede, de acordo com as permissões definidas.

## 8. Grupos

Página: `Grupos`  
Perfis: administrador, gestor

Um grupo organiza peers e utilizadores dentro de uma rede.

### 8.1 Campos do grupo

- Rede: rede WireGuard à qual o grupo pertence.
- Nome: nome amigável do grupo.
- Estado: ativo ou desativado.
- IP inicial: início do intervalo permitido para peers.
- IP final: fim do intervalo permitido para peers.

### 8.2 Comportamento esperado

- O intervalo IP deve estar dentro da rede.
- Peers criados no grupo devem usar IPs dentro do intervalo.
- Utilizadores podem ser associados ao grupo para receber/gerir peers conforme regras.

### 8.3 Membros do grupo

É possível adicionar e remover utilizadores de grupos.

Os logs registam:

- quem fez a alteração;
- que utilizador foi adicionado/removido;
- qual o grupo afetado.

## 9. Peers

Página: `Peers`  
Perfis: administrador, gestor, utilizador comum

Um peer representa um cliente WireGuard.

### 9.1 Campos do peer

- Grupo: grupo onde o peer será criado.
- Utilizador proprietário: dono do peer.
- Nome: nome identificável do peer.
- Descrição: observações internas.
- IP do peer: IP WireGuard atribuído ao cliente.
- Full tunnel: se ativo, o tráfego do cliente usa `0.0.0.0/0`.
- Chave pública: chave pública do cliente.
- Chave privada/preshared: geradas e entregues conforme fluxo suportado.
- Estado: pending, active, disabled, revoked ou failed.

### 9.2 Criação de peers

Administradores e managers podem criar peers.

Utilizadores comuns não podem criar novos peers. Podem apenas gerir os seus próprios peers existentes, dentro das ações permitidas.

Ao criar peer:

- a API valida grupo, IP, proprietário e permissões;
- é criada uma task `CREATE_PEER`;
- o agent aplica o peer no runtime WireGuard;
- a configuração persistente é atualizada;
- o peer muda para ativo quando o agent confirma sucesso.

### 9.3 Alterar peer

Dependendo do perfil:

- administradores/managers podem alterar campos estruturais;
- utilizadores comuns ficam limitados aos próprios peers e aos campos permitidos.

### 9.4 Apagar peer

Ao apagar:

- é criada uma task `DELETE_PEER`;
- o agent remove o peer do runtime WireGuard;
- o peer fica revogado/removido conforme o fluxo implementado;
- o tráfego acumulado mantém-se em base de dados até o registo deixar de existir.

### 9.5 Métricas de peer

Cada peer tem:

- último handshake;
- estado online calculado por janela de tempo;
- RX acumulado;
- TX acumulado.

O WireGuard pode resetar os contadores quando a interface reinicia ou a sessão muda. A plataforma usa acumuladores persistentes em base de dados para manter o total histórico.

## 10. Utilizadores

Página: `Utilizadores`  
Perfil: administrador

### 10.1 Campos do utilizador

- Nome completo.
- Email.
- Perfil: admin, manager ou user.
- Estado: active, disabled ou pending.
- Telefone.
- Descrição.
- Password.
- Confirmação de password.

### 10.2 Criar utilizador

Regras:

- email deve ser único;
- password deve cumprir comprimento mínimo;
- perfil define acesso inicial;
- estado define se pode autenticar.

### 10.3 Editar utilizador

É possível alterar:

- nome;
- email;
- perfil;
- estado;
- telefone;
- descrição;
- password, quando preenchida.

Se a password ficar vazia no formulário de edição, a password atual mantém-se.

### 10.4 Managers de rede

Nesta área é possível atribuir managers a redes.

Campos:

- Manager.
- Network.

Comportamento esperado:

- O utilizador selecionado deve ter perfil manager.
- A rede selecionada passa a fazer parte do âmbito do manager.

## 11. O meu perfil

Página: `O meu perfil`  
Perfis: todos os utilizadores autenticados

Permite cada utilizador editar os próprios dados.

Campos:

- Nome.
- Email.
- Telefone.
- Descrição.
- Nova password.
- Confirmação de password.

Comportamento esperado:

- Cada utilizador só consulta e altera o próprio perfil.
- Alterações de password só são aplicadas quando os campos são preenchidos.
- A página está disponível para admin, manager e user.

## 12. Tarefas do Agent

Página: `Tarefas`  
Perfil: administrador

As tarefas representam operações que a API envia para o agent executar no servidor.

### 12.1 Tipos de tarefa

Exemplos:

- CREATE_NETWORK
- ENABLE_NETWORK
- DISABLE_NETWORK
- DELETE_NETWORK
- SYNC_NETWORK
- RELOAD_NETWORK
- RESTART_NETWORK
- CREATE_PEER
- ENABLE_PEER
- DISABLE_PEER
- DELETE_PEER

### 12.2 Estados

- pending: aguarda execução pelo agent.
- success: agent executou com sucesso.
- failed: agent reportou erro.

### 12.3 Filtros

- Estado.
- Tipo.
- ID do servidor.
- Paginação: 20 por defeito, com opções 50 e 100.

### 12.4 Exportação

É possível exportar:

- PDF.
- XLS.

Âmbito:

- tudo;
- período temporal.

A exportação respeita filtros ativos.

### 12.5 Reexecutar tarefa

Quando disponível, uma tarefa pode ser reativada.

Comportamento esperado:

- a tarefa volta à fila;
- o agent volta a tentar executar;
- novo resultado é registado.

## 13. Logs

Página: `Logs`  
Perfil: administrador

Os logs são usados para auditoria.

### 13.1 Campos

- Nível: info, warn, error, etc.
- Origem: módulo que gerou o evento.
- Entidade: utilizador, servidor, rede, grupo ou peer associado.
- Mensagem: descrição detalhada.
- Data/hora.

### 13.2 Formato auditável

Sempre que possível, os logs mostram ID e nome da entidade.

Exemplo:

`Utilizador 2 (João Machado) criou peer 18 (PeerTeste) no grupo 11 (Grupo de Teste1)`

Se uma entidade já não existir ou não puder ser encontrada, o nome pode aparecer como `indefinido`.

### 13.3 Filtros

- Nível.
- Origem.
- Pesquisa textual.
- Paginação: 20 por defeito, com opções 50 e 100.

### 13.4 Exportação

É possível exportar:

- PDF.
- XLS.

Âmbito:

- tudo;
- período temporal.

A exportação respeita filtros ativos.

## 14. Definições

Página: `Definições`  
Perfil: administrador

Permite configurar dados globais da plataforma.

### 14.1 Endereços públicos

- URL pública da API.
- URL pública do painel.

Estes valores são usados, por exemplo, na geração de pacotes ou configurações externas.

Comportamento esperado:

- Os endereços públicos ficam persistidos em base de dados.
- Só administradores podem alterar.

## 15. Métricas e tráfego

### 15.1 Métricas do servidor

O agent envia periodicamente:

- CPU.
- RAM.
- Disco.
- Uptime.
- número total de peers.
- peers online.
- RX total.
- TX total.
- largura de banda atual RX/TX.

### 15.2 Largura de banda atual

A largura de banda é calculada pelo agent com base na diferença entre duas sincronizações consecutivas.

Primeira sincronização:

- a taxa pode aparecer a zero porque ainda não existe amostra anterior.

Sincronizações seguintes:

- a plataforma mostra bytes por segundo convertidos para Bps, KBps, MBps ou GBps.

### 15.3 Tráfego acumulado por peer

O WireGuard reporta contadores por sessão/interface.

Como esses contadores podem resetar, a plataforma mantém:

- RX acumulado em base de dados.
- TX acumulado em base de dados.
- último RX observado.
- último TX observado.

Em cada sync:

- se o contador atual for maior que o anterior, soma a diferença;
- se o contador atual for menor, assume reset e soma o valor atual;
- o total histórico permanece guardado.

## 16. Agent WireGuard

O agent é instalado em cada servidor WireGuard.

Responsabilidades:

- autenticar na API com secret;
- enviar métricas periódicas;
- listar interfaces WireGuard;
- reportar peers, handshakes e tráfego;
- receber tarefas pendentes;
- executar scripts privilegiados via sudo controlado;
- devolver resultado das tarefas.

### 16.1 Scripts principais

- `wg-agent-create-network`
- `wg-agent-delete-network`
- `wg-agent-enable-network`
- `wg-agent-disable-network`
- `wg-agent-create-peer`
- `wg-agent-delete-peer`
- `wg-agent-ensure-network-routing`
- `wg-agent-clear-network-routing`
- `wg-agent-wg-dump`

### 16.2 Routing e NAT

Para full tunnel funcionar, o servidor deve ter:

- `ip_forward` ativo;
- regras `FORWARD`;
- regra `MASQUERADE`;
- `PostUp` e `PostDown` na configuração WireGuard.

Sem NAT/FORWARD, pode existir handshake mas o tráfego não retorna corretamente.

## 17. Exportações PDF e XLS

As listagens de logs e tarefas permitem exportar.

PDF:

- gera ficheiro PDF diretamente no browser.
- adequado para arquivo e auditoria.

XLS:

- gera ficheiro compatível com Excel.
- adequado para análise e filtros.

Modos:

- Exportar tudo.
- Exportar período.

Notas:

- A exportação respeita os filtros ativos.
- Em período, deve ser indicada pelo menos uma data.

## 18. Boas práticas operacionais

### 18.1 Servidores

- Usar nomes claros.
- Validar que o endpoint público resolve corretamente.
- Regenerar secrets apenas quando necessário.
- Atualizar o agent quando houver novas métricas ou correções.

### 18.2 Redes

- Evitar CIDRs sobrepostos.
- Usar interfaces previsíveis, como `wg0`, `wg1`.
- Validar portas UDP no firewall.
- Confirmar NAT em redes full tunnel.

### 18.3 Peers

- Usar nomes identificáveis.
- Atribuir proprietário correto.
- Evitar reutilização de IPs.
- Remover peers que já não devem ter acesso.

### 18.4 Auditoria

- Consultar logs por período.
- Exportar logs relevantes.
- Validar ações administrativas sensíveis.

## 19. Resolução rápida de problemas

### 19.1 Peer faz handshake mas não navega

Possíveis causas:

- falta de MASQUERADE;
- falta de regra FORWARD;
- `ip_forward` desativado;
- DNS incorreto;
- AllowedIPs incorreto;
- firewall bloqueia retorno.

### 19.2 Agent offline

Verificar:

- serviço `wg-agent`;
- secret correto;
- conectividade com API;
- URL pública da API;
- logs do systemd.

### 19.3 Métricas a zero

Possíveis causas:

- primeira sincronização após restart;
- sem tráfego novo;
- agent desatualizado;
- WireGuard sem peers ativos.

### 19.4 Logs com entidade indefinida

Pode acontecer quando:

- a entidade foi apagada;
- o ID já não existe;
- o log é antigo e não havia contexto suficiente.

## 20. Glossário

- Agent: serviço instalado no servidor WireGuard que comunica com a API.
- API: backend da plataforma.
- CIDR: formato de rede IP, por exemplo `10.20.10.0/24`.
- Full tunnel: modo em que todo o tráfego do cliente passa pela VPN.
- Handshake: confirmação de comunicação WireGuard entre peer e servidor.
- Peer: cliente WireGuard.
- RX: tráfego recebido.
- TX: tráfego enviado.
- Server egress: IP público de saída de um servidor WireGuard.
- Uptime: tempo desde o arranque do servidor.
