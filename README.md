# Voz Clara para Android, iPhone e iPad

O app funciona sozinho no aparelho: não precisa de computador ligado. A memória (dicionário, correções, áudios) fica no aparelho.

## Três formas de instalar

| | Site instalável | Android (.apk) | iPhone e iPad (TestFlight) |
|---|---|---|---|
| Custo | grátis | grátis | US$ 99 por ano, pagos à Apple |
| Conta | uma hospedagem, como o GitHub | GitHub | GitHub + Apple Developer |
| Para quê | testar hoje | uso diário no Android | uso diário no iPhone e iPad |
| Limite | no iPhone e iPad, o pedido de microfone pode voltar a aparecer | o Android pode pedir confirmação extra | cada versão vale 90 dias; gere outra antes |

## Gerar os apps pelo GitHub

1. Crie um repositório chamado `voz-clara`, com a ramificação `main`. Público é o mais simples e gratuito: o código não contém chaves nem dados dele.
2. Envie esta pasta inteira, incluindo `.github` (pasta oculta). Use o GitHub Desktop: pelo site, a pasta oculta costuma ficar de fora e há limite de 100 arquivos por envio.
3. Em Settings > Pages > Source, escolha **GitHub Actions**.
4. Em Settings > Secrets and variables > Actions, crie `ANDROID_CHAVE` e `ANDROID_SENHA` com os valores do arquivo `chave-android.txt`.
5. Em Actions > Gerar apps, toque em **Run workflow**.

Resultado:
- **Site:** `https://SEU-USUARIO.github.io/voz-clara/`
- **Android:** em Releases, `voz-clara.apk`

### iPhone e iPad pelo TestFlight

1. Inscreva-se no Apple Developer Program.
2. Em appstoreconnect.apple.com, crie o app com o identificador `br.com.vozclara.app`. Registre o identificador antes em developer.apple.com > Identifiers. Se já estiver em uso, escolha outro e cadastre-o no GitHub como variável `APPLE_BUNDLE_ID`.
3. Em Users and Access > Integrations, crie uma chave da App Store Connect API com acesso Admin.
4. No GitHub, crie os segredos `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_ISSUER_ID` e `APPLE_KEY_P8` (o conteúdo do arquivo .p8).
5. Rode **Gerar apps** de novo. Depois, em TestFlight, adicione o Apple ID dele como testador interno e instale pelo app TestFlight.

Com um Mac também dá para testar grátis: `npm ci && npm run sincronizar`, abra `ios/App/App.xcodeproj` no Xcode e instale com um Apple ID comum. Nesse modo o app expira em 7 dias.

## Preparar o aparelho dele

Na primeira abertura aparece a tela do familiar:

1. Escolha o serviço, cole a chave e toque em **Salvar e testar**. Para treinar sem chave, escolha Demonstração.
2. Permita o microfone.
3. Ouça as vozes.
4. Toque em **Abrir a tela dele**.

Para voltar depois: na tela inicial dele, segure "familiar" no canto por 3 segundos e responda à conta.

**Evite que ele saia do app sem querer:**
- iPhone e iPad: Ajustes > Acessibilidade > **Acesso Guiado**.
- Android: Configurações > Segurança > **Fixar app** (o nome varia conforme a marca).

**Botão físico:** um controle de apresentação, teclado ou acionador Bluetooth funciona: avançar, Espaço ou 1 = SIM; voltar, Enter ou 2 = NÃO. Prenda o aparelho num suporte na cadeira ou na mesa, para ele não precisar segurar.

## Privacidade

Diferente da versão de computador, aqui **a voz dele vai pela internet** para o serviço escolhido, porque o celular não roda bem o Whisper grande. Para não depender de empresas, a opção "Outro serviço" aceita um servidor próprio, com HTTPS e compatível com a API da OpenAI.

As chaves ficam guardadas no aparelho. Use uma chave só para este app, com limite de gasto, e cancele-a se o aparelho for perdido.

## Limites

- Não é dispositivo médico nem botão de emergência.
- Precisa de internet para entender a fala. Sem ela, o áudio fica guardado e pode ser reenviado.
- O iPhone e o Android não deixam um app falar dentro de uma ligação telefônica. Use o viva-voz em outro aparelho.
- Desinstalar apaga a memória. Use **Salvar cópia** antes.

## Para quem mexer no código

`src/` é o app; `npm run montar` gera `www/`; `npm run testar` roda os testes. Serviços: lista `MODOS` em `src/js/interpretar.js`.
