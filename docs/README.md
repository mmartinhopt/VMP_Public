# Documentação da Plataforma VMP

Esta pasta contém a documentação necessária para compreender, instalar e evoluir a plataforma VMP num repositório público. Os README da raiz, `backend`, `frontend` e `linuxagent` são portas de entrada rápidas; a documentação detalhada fica aqui.

O projeto foi desenvolvido no âmbito de uma unidade curricular de Projeto Informático da Universidade Aberta.

## Guias Principais

- [Enquadramento académico](./enquadramento-academico.md)
- [Manual da plataforma](./manual-plataforma-vmp.md)
- [Backend](./desenvolvimento/backend.md)
- [Frontend](./desenvolvimento/frontend.md)
- [Agente Linux](./desenvolvimento/linuxagent.md)
- [Base de dados](./desenvolvimento/base-de-dados.md)
- [Instalação do agente Linux](./operacao/instalacao-linuxagent.md)

## Referência

- [Referência da API](./referencia/api.md)

## Notas de Manutenção

- Não guardar passwords, tokens, chaves privadas ou segredos nesta documentação.
- Atualizar primeiro os documentos em `docs/` e manter os README apenas como resumo e navegação.
- Quando uma rota, variável de ambiente ou fluxo operacional mudar, rever também a referência da API e o manual da plataforma.
- Material histórico, experimental ou específico da infraestrutura local deve ficar fora do repositório público.
