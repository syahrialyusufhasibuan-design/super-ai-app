@echo off
rem Alias lama untuk jalan.bat; cukup satu peluncur Node (scripts\launch.mjs).
call "%~dp0jalan.bat" %*
exit /b %ERRORLEVEL%
