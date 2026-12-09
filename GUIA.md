# App CN Kids Voluntários: como colocar no ar

Tempo estimado: 20 a 30 minutos. Tudo é gratuito.
Use a **conta Google da coordenação de voluntários**, a mesma da planilha. Assim o app não fica preso à conta de uma pessoa.

---

## Parte 1: Firebase (login e banco de dados)

1. Acesse **console.firebase.google.com** e entre com a conta Google da coordenação.
2. Clique em **Criar um projeto**. Dê o nome `cnkids-voluntarios` e pode desativar o Google Analytics. Aguarde a criação.
3. **Login:** no menu da esquerda, vá em **Criação › Authentication › Vamos começar**. Na aba **Método de login**:
   - ative **Google** (escolha o e-mail da coordenação como e-mail de suporte) e salve;
   - ative **E-mail/senha** (só a primeira chave, sem o "link de e-mail") e salve.
4. **Banco de dados:** vá em **Criação › Firestore Database › Criar banco de dados**.
   - Local: **southamerica-east1 (São Paulo)**.
   - Modo: **produção**.
5. Ainda no Firestore, abra a aba **Regras**. Apague tudo, cole o conteúdo do arquivo `firestore.rules` e clique em **Publicar**.
6. **Configuração do app:** clique na engrenagem ao lado de "Visão geral do projeto" › **Configurações do projeto**. Em "Seus apps", clique no ícone **`</>`** (Web), dê o apelido `cnkids` e clique em **Registrar app** (não precisa marcar o Hosting).
   Vai aparecer um bloco com `const firebaseConfig = { apiKey: ..., authDomain: ..., ... }`.
   Copie esses valores para o arquivo **`firebase-config.js`**, no lugar de cada `COLE_AQUI`.
   (Esses valores não são senha. Quem protege os dados são as regras do passo 5.)

## Parte 2: GitHub Pages (onde o app fica hospedado)

1. Crie uma conta em **github.com**. Sugestão de usuário: `cnkids-voluntarios`.
2. Clique em **+ › New repository**. Nome: `app`. Marque **Public** e clique em **Create repository**.
3. Na página do repositório, clique em **uploading an existing file**. Arraste **todos os arquivos** desta pasta (inclusive o `firebase-config.js` já preenchido) e clique em **Commit changes**.
4. Vá em **Settings › Pages**. Em "Branch", escolha **main** e **/(root)** e clique em **Save**.
   Em 1 ou 2 minutos aparece o endereço, por exemplo `https://cnkids-voluntarios.github.io/app/`.
5. Volte ao Firebase: **Authentication › Configurações › Domínios autorizados › Adicionar domínio** e coloque `cnkids-voluntarios.github.io` (o seu usuário do GitHub + `.github.io`).

## Parte 3: primeiro acesso (você vira super administradora)

1. Abra o endereço do app no celular e entre com o seu Google.
2. Como o banco ainda está vazio, o app vai mostrar "Quero ser voluntário". Preencha e envie.
3. No Firebase, vá em **Firestore Database › Dados › voluntarios** e clique no documento com o seu e-mail. Altere:
   - `status` para `ativo`
   - `perfil` para `superadmin`
4. Atualize o app. Agora aparece a aba **Coordenação**.

## Parte 4: trazer os voluntários da planilha

1. No Google Planilhas, abra a planilha de respostas do formulário e use **Arquivo › Fazer download › Valores separados por vírgula (.csv)**.
2. No app: **Coordenação › Importar planilha do Google Forms**. Escolha o arquivo, confira qual coluna é o e-mail, o nome, o nascimento, o WhatsApp e a coordenação, e clique em **Importar voluntários**.
3. Em **Coordenação › Voluntários e perfis de acesso**, defina quem é coordenador(a) e administrador(a).
4. Cadastre os **horários de entrevista**, o **devocional** e os **eventos**.
5. Avise nos grupos de WhatsApp com o link do app. Mensagem sugerida:
   > O CN Kids agora tem um app para voluntários! Abra [LINK], toque em "Entrar com Google" usando o mesmo e-mail do formulário de cadastro (ou crie uma senha com esse e-mail). No primeiro acesso, confira seus dados. Para instalar, use "Adicionar à tela inicial" no navegador.

Depois da importação, feche o Google Forms antigo ou coloque nele um aviso apontando para o app. Assim ninguém se cadastra pelos dois caminhos.

---

## Como o app funciona

**Perfis**
- **Voluntário(a):** vê o início, os eventos (e confirma presença), a trilha e o perfil.
- **Coordenador(a):** aprova novos cadastros, cuida dos horários de entrevista, publica eventos e o devocional, e vê os aniversariantes da semana.
- **Administrador(a):** tudo do coordenador, mais importar a planilha e mudar perfis.
- **Super administrador(a):** tudo, inclusive nomear administradores.

**Novo voluntário:** entra com o e-mail, preenche o cadastro, agenda a entrevista e fica "aguardando aprovação". Enquanto espera, já pode fazer a trilha. A coordenação aprova no painel.

**Voluntário da planilha:** entra com o mesmo e-mail do formulário, confere os dados e já usa o app.

**Quem entra com e-mail e senha** precisa confirmar o e-mail pelo link que recebe. Quem entra com Google não precisa.

## O que dá para mudar sem programar

O arquivo **`config.js`** tem:
- a lista de **coordenações** que aparece no cadastro (troque pelos nomes reais);
- as **etapas da trilha**. Em `link` dá para colocar o endereço de um e-book ou vídeo (por exemplo, um PDF no Google Drive).

Depois de editar, envie o arquivo de novo para o GitHub (Add file › Upload files).

## Limites do plano gratuito (Firebase Spark)

São bem maiores do que o CN Kids precisa: 50 mil leituras e 20 mil gravações por dia no banco, e 1 GB de dados.

## Cuidados com os dados (LGPD)

- Só coordenação e administração veem os dados de todos. Cada voluntário vê apenas os próprios dados, e dos outros só o nome no aniversário.
- Dê o perfil de coordenador apenas a quem realmente precisa.
- Ninguém consegue apagar um cadastro pelo app. Para desligar alguém, use "Desativar".
