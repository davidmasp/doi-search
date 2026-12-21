
set dotenv-load
set dotenv-required

localbuild:
    npm run build
    mkdir -p ${VAULT}/.obsidian/plugins/doi-search
    cp main.js ${VAULT}/.obsidian/plugins/doi-search/
    cp manifest.json ${VAULT}/.obsidian/plugins/doi-search/
