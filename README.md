# Viralize Briefing v1.0

Central de planejamento mensal da Agência Viralize. Interface branca com identidade visual preta e amarela, responsiva, sem dependências externas no navegador.

## 1. Teste antes de conectar o banco

Abra o arquivo separado `Viralize-Briefing-Demonstracao.html` no navegador (ou sirva a pasta `public` e acesse `/?demo=1`). É um ambiente local com dados **fictícios**, sem login e sem comunicação com Supabase. Permite cadastrar uma empresa, liberar um briefing, copiar ou abrir a área do cliente, responder, comentar, alterar status e gerar PDF pela impressão. As alterações de demonstração ficam no armazenamento local. Os arquivos de teste não são armazenados permanentemente: após recarregar, selecione-os novamente. Alguns navegadores limitam storage de arquivos HTML abertos diretamente; se for o caso, teste a versão hospedada com `?demo=1`.

**Não use a demonstração com dados reais de clientes.** A versão real fica em `/admin` e `/c/<codigo-privado>`.

## 2. Criar o Supabase

1. Acesse https://supabase.com/dashboard e crie um projeto.
2. Entre em **SQL Editor → New query**.
3. Abra `supabase/setup.sql`, copie o conteúdo inteiro para o editor e clique em Run. Use um projeto novo ou faça backup se houver dados existentes.
4. Em **Authentication → Users**, adicione **um usuário administrativo** com o e-mail da agência e uma senha forte. Marque a confirmação automática, se oferecida.
5. Em Authentication, desative novas inscrições públicas se não forem necessárias.
6. Em Settings / API Keys, localize a URL do projeto e as chaves **legacy anon** e **legacy service_role**. O backend desta versão usa explicitamente essas chaves JWT legadas. Nunca publique o service_role, jamais coloque a chave em JavaScript do navegador ou no GitHub.
7. Confirme que o limite global de Storage permite arquivos de 40 MB; o SQL já cria o bucket privado com limite por arquivo de 40 MiB.

## 3. Subir no GitHub

1. Extraia o ZIP.
2. Crie um repositório no GitHub, de preferência privado, chamado `viralize-briefing`.
3. Envie o conteúdo da pasta `viralize-briefing` (arquivos e subpastas), preservando esta estrutura na raiz do repositório:

```
public/
  index.html
  app.js
  styles.css
  demo.js
  favicon.svg
  _headers
  _routes.json
functions/
  api/
    [[path]].js
supabase/
  setup.sql
tests/
package.json
.gitignore
README.md
```

Não envie sua configuração real `.dev.vars`, senhas ou chaves ao GitHub.

## 4. Conectar ao Cloudflare Pages

1. Acesse Cloudflare → Workers & Pages → Create → Pages → Connect to Git (o nome dos botões pode variar).
2. Selecione o repositório `viralize-briefing`.
3. Configuração:
   - Branch de produção: `main`.
   - Framework preset: None / Nenhum.
   - Build command: deixe vazio.
   - Build output directory: `public`.
   - Root directory: raiz do repositório.
4. Em **Settings → Variables and Secrets**, configure para Production (e Preview somente se desejar):

| Nome exato | Valor |
|---|---|
| `SUPABASE_URL` | URL do projeto Supabase, sem barra final |
| `SUPABASE_ANON_KEY` | legacy anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | legacy service_role key (marque como Secret) |
| `ADMIN_EMAIL` | e-mail do usuário criado no Supabase |

5. Faça um novo deploy após configurar as variáveis.
6. Abra o endereço `https://<projeto>.pages.dev/admin` e entre com o e-mail e a senha cadastrados.
7. Opcional: configure um domínio personalizado em Pages → Custom domains.

**Importante:** use Cloudflare Pages com integração Git ou Wrangler. O upload de arquivos estáticos pelo painel não basta para executar as Pages Functions. O diretório `functions` fica na raiz do projeto, não deve ser copiado para `public`.

## 5. Usar o sistema

1. No painel, **Clientes → Novo cliente**. Adicione nome e logo. A aplicação cria um código privado de 64 caracteres automaticamente.
2. Copie o link do cliente ou use o botão WhatsApp. Ele permanece o mesmo nos meses seguintes. Compartilhe apenas com pessoas autorizadas.
3. **Liberar briefing**: selecione uma empresa e mês. Não existe prazo. Não é possível duplicar o mesmo mês para a mesma empresa.
4. O cliente abre seu link, preenche o formulário opcional, adiciona referências e envia fotos/vídeos ou deixa o planejamento por conta da Viralize.
5. A equipe abre o briefing; envia comentários visíveis ao cliente e atualiza o status.
6. A edição pelo cliente é bloqueada em **Em produção** e **Finalizado**. Se precisar, mude para **Em análise** para reabrir. Um briefing ainda não enviado fica em Aguardando; o cliente deve enviar antes de iniciar produção.
7. **Exportar PDF** abre a impressão do navegador: escolha **Salvar como PDF**. O documento contém as respostas, status, nomes dos arquivos e comentários; os vídeos e fotos são baixados separadamente.
8. Para revogar um link, vá em Clientes → Gerenciar → Revogar e gerar novo link. Todos os briefings continuam associados à empresa.

## 6. Segurança e limites

- O navegador nunca recebe a chave service_role. O servidor de Pages valida a sessão do Supabase Auth e o e-mail administrativo para todas as operações administrativas.
- A área do cliente utiliza um token aleatório de 256 bits. A API exige o token e restringe cada leitura/alteração à empresa correspondente. O token pode ser revogado. Não existe senha para o cliente por decisão aprovada; qualquer pessoa que possua o link terá acesso aos dados daquela empresa.
- As tabelas usam RLS e o armazenamento não é público. O backend valida manualmente o escopo das consultas, status, formatos e tamanho dos arquivos. Uploads são limitados a 40 MiB por arquivo, para acomodar o limite de 50 MB do plano Free do Supabase. Para arquivos maiores, envie links de referência. O quota total do plano também se aplica.
- Os comentários são publicados em nome de “Equipe Viralize”, sem identificação individual, por escolha de login compartilhado.
- Recomenda-se senha forte, controle do compartilhamento de links, cópias de segurança do Supabase, monitoramento de armazenamento e configuração de rate limiting na Cloudflare antes de uso amplo.
- O PDF é produzido pela função de impressão do navegador.
- A demonstração não usa banco real. A produção depende de criar o projeto, executar o SQL e configurar as quatro variáveis. Não inclua credenciais no ZIP.

## 7. Verificação

`npm test` executa testes da função API com respostas simuladas do Supabase. Não requer dependências. A implantação real deve ser testada depois da configuração, com uma empresa fictícia:
- Login administrativo correto e incorreto.
- Criar cliente, liberar mês, abrir o link e enviar o briefing.
- Enviar arquivo de teste, abrir no painel, responder e exportar PDF.
- Alterar para produção e verificar que o cliente não consegue editar.
- Reabrir para análise, revogar link e confirmar que o antigo deixa de funcionar.
- Verificar acesso em celular e confirmar que um cliente não acessa o briefing de outro.

Documentação oficial:
- https://developers.cloudflare.com/pages/functions/routing/
- https://developers.cloudflare.com/pages/configuration/build-configuration/
- https://supabase.com/docs/guides/storage/uploads/file-limits
