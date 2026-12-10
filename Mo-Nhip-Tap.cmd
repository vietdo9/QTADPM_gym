@echo off
cd /d "%~dp0"
if not exist .env copy .env.example .env
npm install
npm start -- --open
