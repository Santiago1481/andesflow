<#
  Crea el repositorio git local con un historial de commits coherente (convención "tipo(alcance): descripción")
  y, si se indica -Remote, lo conecta a GitHub y publica la rama main.

  Uso (desde la carpeta raíz del proyecto):
    .\scripts\git-init.ps1
    .\scripts\git-init.ps1 -Remote https://github.com/TU_USUARIO/andesflow.git
  Si git no tiene tu identidad configurada, añade: -Nombre "Tu Nombre" -Correo "tu-correo@ejemplo.com"
#>
param([string]$Remote = '', [string]$Nombre = '', [string]$Correo = '')

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw 'Git no está instalado o no está en el PATH.' }
if (Test-Path .git) { throw 'Ya existe un repositorio git en esta carpeta (.git). Elimínalo o continúa con git remote add / git push.' }
git init -b main | Out-Null
if ($Nombre) { git config user.name $Nombre }
if ($Correo) { git config user.email $Correo }
if (-not (git config user.name) -or -not (git config user.email)) {
  Remove-Item .git -Recurse -Force
  throw 'Falta tu identidad de git. Vuelve a ejecutar con:  -Nombre "Santiago Chaparro Riaño" -Correo "el-correo-de-tu-cuenta-de-GitHub"'
}

function Save-Commit([string]$Message, [string[]]$Paths) {
  git add -- $Paths
  if ($LASTEXITCODE -ne 0) { throw "git add falló para: $Paths" }
  git commit -q -m $Message
  if ($LASTEXITCODE -ne 0) { throw "git commit falló: $Message" }
  Write-Host "  ✔ $Message"
}

Write-Host 'Creando commits...'
Save-Commit 'chore: estructura inicial del proyecto y licencia' @('.gitignore', '.dockerignore', 'package.json', 'LICENSE')
Save-Commit 'feat(shared): micro-framework HTTP, cliente con timeout, configuración y logger JSON' @('src/shared/http.js', 'src/shared/client.js', 'src/shared/config.js', 'src/shared/logger.js')
Save-Commit 'feat(shared): patrones de resiliencia (circuit breaker, retry, caché TTL, rate limiter)' @('src/shared/circuit-breaker.js', 'src/shared/retry.js', 'src/shared/cache.js', 'src/shared/rate-limiter.js')
Save-Commit 'feat(inventory): servicio de inventario con reservas idempotentes y compensación' @('src/services/inventory')
Save-Commit 'feat(broker): broker Pub/Sub con reintentos de entrega y dead letter queue' @('src/services/broker')
Save-Commit 'feat(notifications): consumidor del evento order.created' @('src/services/notifications')
Save-Commit 'feat(orders): servicio de pedidos con repositorio, saga y cliente resiliente' @('src/services/orders')
Save-Commit 'feat(gateway): API Gateway con caché cache-aside, rate limiting y salud agregada' @('src/gateway/index.js')
Save-Commit 'feat(ui): consola web de operación para demostrar la resiliencia' @('src/gateway/public')
Save-Commit 'feat: orquestador start-all y script de prueba de carga' @('src/start-all.js', 'scripts/load.js')
Save-Commit 'test: pruebas de patrones y de sistema completo (15 casos)' @('test')
Save-Commit 'build: Dockerfile, docker-compose y blueprint de Render para despliegue en la nube' @('Dockerfile', 'docker-compose.yml', 'render.yaml')
Save-Commit 'docs(uml): diagramas de casos de uso, clases, secuencia y despliegue' @('docs/diagrams')
Save-Commit 'docs: informe técnico, presentación y generador de entregables' @('docs/src', 'docs/build.js', 'docs/config.json', 'docs/entregables', 'docs/img')
Save-Commit 'docs: README con arquitectura, ejecución, despliegue y resultados' @('README.md')
Save-Commit 'chore: script de inicialización del repositorio' @('scripts/git-init.ps1')

$pending = git status --porcelain
if ($pending) { Write-Warning "Quedaron archivos sin commitear:`n$pending" }

if ($Remote) {
  git remote add origin $Remote
  git push -u origin main
  Write-Host "Publicado en $Remote"
} else {
  Write-Host "`nListo. Para publicar:  git remote add origin https://github.com/TU_USUARIO/andesflow.git ; git push -u origin main"
}
git log --oneline
