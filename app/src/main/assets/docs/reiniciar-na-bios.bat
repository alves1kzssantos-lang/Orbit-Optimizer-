@echo off
rem Orbit Optimizer - reinicia o PC direto na BIOS/UEFI (Windows 8, 10 e 11)
net session >nul 2>&1
if %errorlevel% neq 0 (
  echo Pedindo permissao de administrador...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
echo O computador vai reiniciar e abrir a BIOS/UEFI em 5 segundos.
echo Feche esta janela agora para cancelar.
timeout /t 5
shutdown /r /fw /t 0
if %errorlevel% neq 0 (
  echo.
  echo Nao foi possivel. Este PC pode usar BIOS legado ^(sem UEFI^).
  echo Use a tecla da fabricante ao ligar ^(veja o guia do Orbit^).
  pause
)
