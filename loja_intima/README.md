# Loja virtual de moda íntima

Projeto com duas interfaces conectadas ao mesmo servidor:

- **Loja do cliente:** `http://localhost:3000/`
- **Painel administrativo:** `http://localhost:3000/admin`

## Recursos

- Catálogo com busca e filtros por categoria.
- Carrinho salvo no navegador.
- Finalização do pedido depois de adicionar produtos, sem exigir cadastro ou senha de cliente.
- Pedidos persistidos em arquivo JSON e exibidos no painel.
- Cadastro, edição e retirada de produtos, incluindo foto, preço e custo.
- Indicadores de faturamento e lucro estimado.
- Edição dos dados públicos da loja e alteração da senha administrativa.

## Executar

É necessário Node.js LTS. O projeto não usa dependências externas.

**Windows:** instale Node.js LTS, extraia a pasta e execute `run.bat`.

**Linux:** execute `chmod +x run.sh` e depois `./run.sh`.

A senha inicial do painel é `admin123`. Altere-a em **Informações da loja → Alterar senha do painel** antes de divulgar o site.

## Personalização inicial

O nome `Sua Loja` é provisório. Abra o painel e altere o nome, frase de apresentação, telefone, endereço e informações de entrega. Os dados iniciais de responsável, telefone e endereço foram preenchidos conforme as informações fornecidas.

Cadastre os produtos e informe o custo de cada um. O lucro exibido é uma estimativa: soma o valor dos pedidos não cancelados e subtrai o custo dos itens. Ele não desconta despesas extras, taxas, embalagens ou frete.

## Importante

O sistema registra pedidos, mas não cobra pagamentos nem calcula frete automaticamente. As opções de pagamento são para combinar com a loja. Para publicar na internet, use hospedagem Node.js com HTTPS, domínio, backups e configuração de segurança apropriada. Não exponha o computador pessoal diretamente à internet.

Os dados ficam em `data/db.json`, o hash da senha fica em `data/admin.json` e as imagens enviadas ficam em `public/uploads/`. Faça backup desses arquivos e dessa pasta.


## Publicar na Railway (Node.js)

1. Envie o conteúdo desta pasta para um repositório GitHub (pode ser privado).
2. Na Railway, crie um projeto e escolha fazer deploy a partir do repositório GitHub.
3. No serviço da loja, adicione um Volume com Mount Path `/app/data`.
4. Em Variables, configure `NODE_ENV=production` e `ADMIN_PASSWORD` com uma senha forte e exclusiva.
5. Configure o comando de início como `npm start` caso a Railway não o detecte automaticamente.
6. Em Settings → Networking, gere um domínio público. O mesmo domínio atende a loja e `/admin`.

O volume `/app/data` preserva o banco JSON, o hash da senha administrativa e as fotos dos produtos. Não remova nem formate o volume. Faça backups regulares. A Railway documenta volumes persistentes e o uso de `/app/data` para aplicações que gravam em `./data`.

Antes de divulgar, teste um pedido, uma alteração de produto e o envio de uma foto. Confira também a troca da senha inicial. O projeto registra pedidos, mas não processa pagamentos.
