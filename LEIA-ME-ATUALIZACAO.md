# Viralize Briefing v1.1 — atualização para instalação existente

1. Entre no Supabase do projeto ViralizeBriefing, SQL Editor → New query.
2. Copie todo o conteúdo de supabase/update-v1.1.sql e execute. O script cria duas funções protegidas, **sem apagar nenhum dado ao ser executado**.
3. No GitHub, abra a raiz do repositório ViralizeBriefing. Em Add file → Upload files, envie as pastas functions, public, supabase e tests contidas neste pacote, mantendo os caminhos originais. Os arquivos de mesmo nome serão atualizados. Não exclua arquivos que não estão no pacote. Não envie a pasta Atualizacao-Viralize-Briefing-v1.1 inteira como uma subpasta.
4. Faça Commit changes. Cloudflare Pages fará a publicação automática.
5. Aguarde Success. Acesse o painel e atualize a página.
6. Em Clientes, veja botões Editar e Excluir. Em Briefings, abra o registro ou use os botões Editar e Excluir diretamente na lista.
7. Teste primeiro com cliente/briefing fictícios. Editar preserva links privados, status, comentários e arquivos. Excluir briefing preserva o cliente. Excluir cliente remove todo seu histórico após confirmação. A exclusão é permanente.

A atualização mantém a compatibilidade com as chaves novas do Supabase (sb_publishable e sb_secret) e as antigas. Não altere variáveis, autenticação, pasta public ou domínio. O SQL e o código precisam estar atualizados para a exclusão funcionar.

Os registros e seus arquivos privados são removidos: se uma chamada ao Storage falhar, o painel avisa que pode ser necessária limpeza manual no bucket privado. Os testes automatizados usaram respostas simuladas, não o banco real.
