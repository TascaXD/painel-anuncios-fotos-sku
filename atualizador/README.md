# Atualizador em 1 clique — Fotos por SKU

Este atualizador permite que o botão **"Atualizar agora"** dentro da extensão baixe a nova versão do GitHub, substitua apenas os arquivos de código (preservando o `catalogo-inicial.csv` local e os dados salvos no navegador) e recarregue a extensão automaticamente.

## Instalação (apenas 1 vez por PC)

1. Tenha **Python 3** instalado no PC.
2. Dê dois cliques em `instalar-atualizador.cmd`.
3. Confirme a pasta da extensão (`extensao/`) e cole o **ID da extensão** (copiado em `chrome://extensions`, `edge://extensions` ou `opera://extensions`).
4. Pronto. Não precisa de permissão de administrador (registra em `HKCU`).

## Como publicar uma nova versão no GitHub

No arquivo `fotos-por-sku/versao.json` do repositório `TascaXD/PROJETOS`, inclua o campo `downloadUrl` apontando para o ZIP da versão (em HTTPS do GitHub, **sem** o `catalogo-inicial.csv`):

```json
{
  "version": "0.7.18",
  "notes": "Resumo do que mudou.",
  "downloadUrl": "https://github.com/TascaXD/PROJETOS/releases/download/v0.7.18/Fotos-por-SKU-0.7.18-sem-csv.zip"
}
```
