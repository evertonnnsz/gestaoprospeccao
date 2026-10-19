# Recuperar acesso do Administrador

O login do administrador é **admin@crmprospect.com** (Everton Souza).

A senha não pode ser recuperada, porque é guardada de forma criptografada e ninguém consegue lê-la. A solução é definir uma senha nova.

## O que será feito
1. Definir uma senha nova para admin@crmprospect.com diretamente no banco de dados.
2. Garantir que a conta continua aprovada e com perfil de administrador.
3. Enviar a nova senha aqui no chat. Troque-a depois do primeiro acesso.

## Detalhes técnicos
- Atualizar `auth.users.encrypted_password` com `crypt('<nova senha>', gen_salt('bf'))` para esse usuário.
- Confirmar `profiles.is_approved = true` e que existe a role `admin` em `user_roles`.
