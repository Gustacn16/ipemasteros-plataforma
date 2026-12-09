# Runbook: API oficial da Meta (WhatsApp)

Passo a passo para ligar a API oficial do WhatsApp (a da Meta) no site `teste`. Ela serve para os disparos de modelos aprovados pela Meta. Faça um passo de cada vez, com o Claude guiando. **O token e os segredos nunca são colados no chat**: só direto no painel da Hostinger.

Você precisa ser administrador do portfólio da IPEMaster no Business Manager e ter acesso ao app `IPEMASTER - CLAUDE` no developers.facebook.com.

## Dados da conta

| Item | Valor |
|---|---|
| WABA ID (conta do WhatsApp Business) | `1165195782826944` |
| App | `IPEMASTER - CLAUDE` (ID `1511909577474473`) |
| Número | +55 62 3190-2875 |
| ID do número (provável) | `1400073463200537` (confirme no passo 7) |

## 1. As 5 variáveis e de onde vem cada uma

| Variável | De onde vem | Estado |
|---|---|---|
| `WHATSAPP_OFICIAL_TOKEN` | Token do usuário do sistema **Conversions API ipe**, com as permissões `whatsapp_business_messaging` e `whatsapp_business_management`. Validade: **Nunca**. | Já está no hPanel de teste (2026-12-09) |
| `WHATSAPP_OFICIAL_NUMERO_ID` | ID do número (passo 7) | Já está no hPanel de teste |
| `WHATSAPP_OFICIAL_WABA_ID` | `1165195782826944` | Já está no hPanel de teste |
| `WHATSAPP_OFICIAL_APP_SECRET` | Passo 3 | **Falta** |
| `WHATSAPP_OFICIAL_VERIFICACAO` | Passo 2 | **Falta** |

Sem as três primeiras, a tela mostra "API oficial não configurada" e nada é enviado. As duas que faltam servem só para o webhook (as respostas e os avisos da Meta).

## 2. Gerar o token de verificação (`WHATSAPP_OFICIAL_VERIFICACAO`)
No terminal do Mac, rode:

```bash
openssl rand -hex 32
```

Vai aparecer um texto de 64 letras e números. Esse texto é a sua senha de verificação do webhook. Guarde no seu gerenciador de senhas. Ele vai para o hPanel (passo 4) e também para a Meta (passo 5), e precisa ser **o mesmo nos dois lugares**.

## 3. Pegar o segredo do app (`WHATSAPP_OFICIAL_APP_SECRET`)
1. Abra https://developers.facebook.com/apps e entre no app **IPEMASTER - CLAUDE**.
2. No menu da esquerda, vá em **Configurações do app → Básico**.
3. Em **Chave secreta**, clique em **Mostrar**, confirme a senha da sua conta Meta e copie.

Esse valor é usado para conferir se as mensagens do webhook vêm mesmo da Meta.

## 4. Guardar as duas variáveis na Hostinger
1. Abra o hPanel → **Sites** → `teste.plataformaipemaster.com.br` → **Node.js** (ou "Implantações") → **Variáveis de ambiente**.
2. Adicione `WHATSAPP_OFICIAL_APP_SECRET` e `WHATSAPP_OFICIAL_VERIFICACAO`, cada uma com o valor do seu passo 2 ou 3. Salve.
3. Avise o Claude: ele publica de novo para as variáveis valerem.

## 5. Configurar o webhook no app da Meta
1. No app **IPEMASTER - CLAUDE**, abra o produto **WhatsApp → Configuração**.
2. Em **Webhook**, clique em **Editar** (ou **Configurar**) e preencha:
   - **URL de callback:** `https://teste.plataformaipemaster.com.br/api/whatsapp-oficial/webhook`
   - **Token de verificação:** o mesmo texto do passo 2.
3. Clique em **Verificar e salvar**. Se der erro, confira se a variável do passo 4 já foi publicada.
4. Ainda no webhook, marque estes campos e salve:
   - `messages`
   - `message_template_status_update`
   - `phone_number_quality_update`

## 6. Ligar os avisos da Meta em Ajustes
1. No sistema, abra **Configurações → WhatsApp → Ajustes** (`/whatsapp/configuracoes`).
2. No cartão **API oficial**, confira se aparece "variáveis prontas".
3. Clique em **Ligar avisos da Meta**. Isso inscreve o app na conta do WhatsApp, para a Meta enviar as respostas e os status ao webhook.

Se a tela mostrar erro, leia a mensagem: ela já diz o que falta (quase sempre o token sem a permissão certa, ou o webhook ainda não verificado).

## 7. Conferir o ID do número
Dá para confirmar de dois jeitos:

- **Em Ajustes:** o cartão **API oficial** mostra o número e o estado dele. Se o número aparece como conectado, o token e o ID estão certos.
- **Pelo Explorador da Graph API:** abra https://developers.facebook.com/tools/explorer, escolha o app `IPEMASTER - CLAUDE`, cole o token no campo de acesso (só lá, nunca no chat) e rode:

  ```
  GET /1165195782826944/phone_numbers
  ```

  Na resposta, o campo `id` do número +55 62 3190-2875 deve ser `1400073463200537`. Se for outro, troque `WHATSAPP_OFICIAL_NUMERO_ID` no hPanel (passo 4).

## 8. Erro 133010 ("o número oficial ainda não foi registrado na Meta")
Esse erro quer dizer que o número ainda não foi registrado na API de Cloud. Para resolver, registre o número com um PIN de 6 dígitos que você escolhe agora e guarda no gerenciador de senhas:

```
POST /1400073463200537/register
```

No corpo da chamada, envie `messaging_product` como `whatsapp` e o `pin` com os 6 dígitos. Depois refaça o envio. Se a Meta recusar a chamada, leia a mensagem de erro dela e peça ajuda ao Claude antes de tentar de novo.

## 9. Preços e limites
- **Preço por mensagem (Brasil, US$):** utilidade `0,0068`, marketing `0,0625`. Esses valores são os iniciais e podem ser editados em **Ajustes**.
- **Limite mensal:** começa em **US$ 50**, também editável em Ajustes. Os disparos aprovados já reservam o custo estimado, então um disparo que passa do limite nem chega a ser aprovado.
- **Limite diário:** depende da faixa (tier) que a Meta dá ao número. A faixa `TIER_250` é 250 conversas por dia, `TIER_1K` é 1.000, e assim por diante. Sem leitura da Meta, o sistema usa 250.

## 10. Nunca colar token no chat
- Token, chave secreta e PIN **nunca** vão para o chat, para um arquivo do projeto ou para um print.
- Se algum deles vazar, avise o Claude na hora. Aí você gera outro valor (o token no usuário do sistema, a chave secreta em **Configurações do app → Básico**, e o PIN escolhendo outros 6 dígitos) e troca no hPanel.

## 11. Cron
Não precisa de linha nova. A linha `envios-whatsapp` (a cada 5 minutos, passo 18 de `docs/runbooks/whatsapp-motor-vps.md`) agora também manda os disparos oficiais e atualiza os modelos a cada hora.

## Problemas comuns

| Mensagem | O que fazer |
|---|---|
| "API oficial não configurada" | Falta uma das três primeiras variáveis (passo 1). |
| "Este número não tem WhatsApp." | Confira o número digitado no disparo. |
| "Passou a janela de 24 h: só modelo aprovado." | Use um modelo aprovado pela Meta, não texto livre. |
| "O modelo não existe ou não está aprovado." | Veja o estado do modelo em **Modelos** e envie para aprovação de novo, se preciso. |
| "O número oficial ainda não foi registrado na Meta." | Erro 133010: passo 8. |
| "Muitos envios seguidos; tente mais tarde." | Espere alguns minutos. O sistema não repete sozinho. |
| "O custo estimado passa do limite do mês" | Aumente o limite em Ajustes ou espere o mês virar. |
| "A Meta não confirmou o envio." | O envio não foi repetido. Veja em **Disparos** antes de reenviar, para não mandar duas vezes. |
