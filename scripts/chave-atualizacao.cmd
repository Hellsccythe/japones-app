@echo off
rem Cria a chave que assina as atualizacoes do PC e a envia aos secrets do GitHub.
rem A senha e digitada por voce aqui; ela nao fica gravada em nenhum arquivo.
setlocal
if not defined KEY set "KEY=E:\chaves\japones-updater.key"
set "REPO=Hellsccythe/japones-app"
cd /d "%~dp0..\server\app"
if exist "%KEY%" goto tem
echo.
echo PASSO 1 de 3: invente uma senha e digite duas vezes.
echo Nada aparece na tela enquanto voce digita. Anote essa senha.
echo.
call npm run tauri -- signer generate -w "%KEY%"
if errorlevel 1 goto erro
goto enviar
:tem
echo A chave ja existe em %KEY% - nao vou criar outra.
:enviar
echo.
echo PASSO 2 de 3: enviando a chave para o GitHub...
call gh secret set TAURI_SIGNING_PRIVATE_KEY --repo %REPO% < "%KEY%"
if errorlevel 1 goto erro
echo.
echo PASSO 3 de 3: cole ou digite a MESMA senha e aperte Enter.
call gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD --repo %REPO%
if errorlevel 1 goto erro
echo.
echo PRONTO. Guarde uma copia de %KEY% e da senha fora deste PC.
pause
exit /b 0
:erro
echo.
echo Algo deu errado. Tire um print desta janela.
pause
exit /b 1
