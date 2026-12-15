@echo off
setlocal
set "siteCompiler=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
set "siteBuildFolder=%TEMP%\PainelDadosSite-%RANDOM%-%RANDOM%"
mkdir "%siteBuildFolder%" || exit /b 1
"%siteCompiler%" /nologo /codepage:65001 /target:winexe /win32manifest:"%~dp0DadosSiteApp.manifest" /out:"%siteBuildFolder%\PainelDadosSite.exe" /r:System.Windows.Forms.dll /r:Microsoft.VisualBasic.dll "%~dp0DadosSiteApp.cs" "%~dp0PreencherDadosSite.cs"
if errorlevel 1 exit /b 1
start "" /wait "%siteBuildFolder%\PainelDadosSite.exe" "%~dp0."
del "%siteBuildFolder%\PainelDadosSite.exe"
rmdir "%siteBuildFolder%"
