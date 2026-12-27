# 2 · Aldea local y aldea en Google Cloud con SSH

## Objetivo

Ejecutar dos aldeas independientes: una en tu ordenador y otra en una VM de Compute Engine. Cada una tiene su propio `world_id` y PostgreSQL. Un túnel SSH comunica las aplicaciones en ambos sentidos sin publicar la API de la aldea ni PostgreSQL en Internet. El túnel cifra el tráfico; `TRAVEL_TOKEN` autentica los viajes, pero no cifra HTTP por sí solo.

```text
Aldea local → túnel SSH → aldea GCP
Aldea local ← túnel SSH ← aldea GCP
PostgreSQL local         PostgreSQL de GCP
```

La topología se ha probado con Docker Desktop en un Mac y Docker Engine en una VM Ubuntu de Compute Engine: un aldeano viajó y regresó, y otro viaje pendiente se completó al recuperar el túnel. **Windows y Linux como ordenador anfitrión necesitan validación adicional**; sigue las comprobaciones de cada paso y avisa al profesor si no funciona. La prueba se realizó con una cuenta Owner; no se ha validado aún con una cuenta de alumno que solo tenga Editor.

## 1. Requisitos y permisos

- Completa la [práctica local](https://github.com/mimove/edem2627-aldea/blob/main/docs/01-aldea-postgresql.md). Conserva su archivo de mundo, `.env`, nombre de proyecto Compose y volumen PostgreSQL. El identificador de la aldea aparece en `world.world_id` de `http://localhost:8000/api/state`.
- Crea una VM Linux en Compute Engine, instala Docker y configura la CLI siguiendo la [primera práctica](01-compute-engine-docker.md). Este ejercicio requiere Docker Compose **2.24.4 o posterior** por la etiqueta `!override`; compruébalo con `docker compose version` en ambos equipos. Para puertos publicados en localhost usa Docker Engine **28.0.0 o posterior**; comprueba el servidor con `docker version`.
- La vía probada usa **SSH directo por la IP externa de la VM**, con acceso TCP 22 permitido desde tu conexión. No requiere instalar otra VPN ni asignar Owner. Las reglas de red, claves SSH, políticas de organización y permisos efectivos deben permitir la conexión. Restringe el acceso SSH a tu IP cuando sea posible; consulta al profesor si la red o el proyecto lo impiden.
- El rol Editor incluye permisos para gestionar metadatos de Compute Engine, pero **por sí solo no garantiza** el acceso SSH: OS Login, la cuenta de servicio de la VM y las políticas de la organización pueden requerir permisos adicionales. Si usáis IAP en lugar de SSH directo, el permiso de túnel IAP tampoco está incluido en Editor y debe estar autorizado por el administrador. No cambies roles ni políticas por tu cuenta. Consulta la [guía de SSH de Google](https://docs.cloud.google.com/compute/docs/connect/standard-ssh).

> No abras a Internet los puertos de la aldea ni PostgreSQL. La regla de Mario del ejercicio anterior no se utiliza para esta práctica. No ejecutes `docker compose down -v`: borraría el volumen de la partida.

## 2. Crear la aldea de GCP

En la **terminal de la VM**, clona el repositorio y crea un mundo nuevo:

```bash
git clone https://github.com/mimove/edem2627-aldea.git
cd edem2627-aldea
python3 tools/create_world.py --world-id aldea-gcp --name "Aldea de GCP" --seed clase-gcp --output world-local.json
```

El `world_id` debe ser distinto al de tu ordenador. No sobrescribas el archivo ni cambies la identidad de un mundo que ya tenga datos. En ambos equipos usa la misma versión compatible del repositorio de la aldea.

Para una instalación nueva genera dos valores independientes en una máquina de confianza:

```bash
python3 -c 'import secrets; print(secrets.token_hex(32))'
```

Ejecuta el comando dos veces. El primer valor será el token de viaje compartido y el segundo la contraseña PostgreSQL **solo de la VM**. No compartas la contraseña de la base ni publiques los valores. Si ya tienes un token para otras aldeas, conserva el existente y configura el mismo en cada participante.

En la VM, crea `.env` solo si aún no existe y edítalo:

```bash
umask 077
if [ ! -e .env ]; then touch .env; fi
chmod 600 .env
nano .env
```

Para una instalación nueva, introduce lo siguiente. Sustituye `aldea-local` por el `world.world_id` real del ordenador:

```dotenv
WORLD_FILE=./world-local.json
POSTGRES_PASSWORD=VALOR_HEX_DE_LA_BASE_DE_GCP
TRAVEL_TOKEN=TOKEN_DE_VIAJE_COMPARTIDO
TRAVEL_PEERS={"aldea-local":"http://127.0.0.1:18001"}
```

En el `.env` del **ordenador**, conserva el mundo, contraseña y demás valores existentes. Añade o actualiza solo las variables de viaje:

```dotenv
TRAVEL_TOKEN=TOKEN_DE_VIAJE_COMPARTIDO
TRAVEL_PEERS={"aldea-gcp":"http://host.docker.internal:18000"}
```

Si ya tienes destinos, añádelos al mismo objeto JSON sin perderlos y mantén la misma credencial compartida entre los participantes. Cada clave debe coincidir exactamente con el `world_id` del destino. Los archivos `.env` y `world-local.json` no se suben a Git. **No cambies** `POSTGRES_PASSWORD` de una base existente: modificar `.env` no actualiza la contraseña almacenada en PostgreSQL.

## 3. Limitar los servicios y arrancar

La aplicación de GCP compartirá la red del anfitrión Linux para poder alcanzar el extremo inverso del túnel en `127.0.0.1`. El siguiente archivo la hace escuchar solo en localhost y conecta con PostgreSQL en localhost. **La red host da al contenedor acceso a la red del anfitrión**; úsala solo en la VM Linux de esta práctica.

En la VM, desde el repositorio, crea `compose-gcp-ssh.yml`:

```yaml
services:
  app:
    network_mode: host
    ports: !override []
    command: ["uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "8000"]
    environment:
      DATABASE_URL: postgresql://${POSTGRES_USER:-edem}:${POSTGRES_PASSWORD:-edem_dev_pass}@127.0.0.1:5432/${POSTGRES_DB:-edem_world}
```

El servicio `db` del Compose original publica `5432` en `127.0.0.1`. La configuración anterior sustituye la publicación de `app`, por lo que la app escucha únicamente en `127.0.0.1:8000`. Antes de arrancar, comprueba los puertos sin imprimir secretos:

```bash
docker compose -f docker-compose.yml -f compose-gcp-ssh.yml config --format json | python3 -c 'import json,sys; d=json.load(sys.stdin); print("Red de app:", d["services"]["app"].get("network_mode")); print("Puertos de app:", d["services"]["app"].get("ports", [])); print("Puertos de db:", d["services"]["db"]["ports"])'
```

Debe mostrar red `host`, ningún puerto publicado por Compose para `app` y `127.0.0.1` para PostgreSQL. Si no coincide, detente. Después arranca:

```bash
docker compose -f docker-compose.yml -f compose-gcp-ssh.yml up -d --build
docker compose -f docker-compose.yml -f compose-gcp-ssh.yml ps
curl --fail http://127.0.0.1:8000/api/state
```

En Linux, antepón `sudo` a Docker si tu instalación lo requiere. Si tu VM tiene el caso de Ubuntu 26.04 en que `sudo` falla y `sudo.ws -l` confirma que tu usuario está autorizado, puedes usar `sudo.ws docker ...`; consulta al administrador si ambas variantes lo rechazan. La salida de `/api/state` debe mostrar el `world_id` de GCP y `state.db_mode` igual a `postgres`.

En el **ordenador**, crea un archivo `compose-local-ssh.yml` en el repositorio:

```yaml
services:
  app:
    ports: !override
      - "127.0.0.1:8000:8000"
```

Después de comprobar la configuración, recrea la aplicación con los mismos archivos Compose y el mismo nombre de proyecto que utilizabas para la partida. Si ya tienes un archivo adicional o un nombre de proyecto explícito, consérvalos e incorpora este ajuste sin reemplazar el volumen:

```bash
docker compose -f docker-compose.yml -f compose-local-ssh.yml config --format json | python3 -c 'import json,sys; d=json.load(sys.stdin); print("Puertos de app:", d["services"]["app"]["ports"]); print("Puertos de db:", d["services"]["db"]["ports"])'
docker compose -f docker-compose.yml -f compose-local-ssh.yml up -d --build
docker compose -f docker-compose.yml -f compose-local-ssh.yml ps
```

Verifica que los puertos 8000 y 5432 están ligados solo a `127.0.0.1`. En Docker Desktop, `host.docker.internal` permite al contenedor local alcanzar el túnel del anfitrión. La ruta se ha verificado en macOS; compruébala en otros sistemas antes de usarla en clase.

## 4. Abrir el túnel bidireccional

En el **ordenador**, sustituye los marcadores por el nombre y la zona de la VM. Este comando utiliza SSH directo; deja la terminal abierta:

```bash
gcloud compute ssh NOMBRE_DE_LA_VM --zone ZONA_DE_LA_VM -- -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -L 127.0.0.1:18000:127.0.0.1:8000 -R 127.0.0.1:18001:127.0.0.1:8000
```

`-L` hace que el puerto local 18000 llegue a la aldea de GCP; `-R` hace que el puerto 18001 de la VM llegue a la aldea del ordenador. Ambos escuchan en localhost. `-N` mantiene la conexión para los túneles sin abrir una terminal remota. Si el puerto está ocupado, detente y cambia el puerto en el comando y en el `TRAVEL_PEERS` correspondiente. Si la VM solo permite IAP, consulta al profesor: usar `--tunnel-through-iap` requiere configuración y permisos adicionales.

En otra terminal del **ordenador**, comprueba que ambas aplicaciones responden:

```bash
curl --fail http://127.0.0.1:8000/api/state
curl --fail http://127.0.0.1:18000/api/state
```

La primera respuesta debe identificar la aldea local y la segunda `aldea-gcp`; ambas deben usar PostgreSQL. Además, verifica los destinos **desde los contenedores**; no basta con que el anfitrión acceda. Ejecuta este comando desde el repositorio de cada equipo, usando sus archivos Compose correspondientes:

```bash
docker compose -f docker-compose.yml -f ARCHIVO_OVERRIDE.yml exec -T app python -c 'import json,os,urllib.request; p=json.loads(os.environ["TRAVEL_PEERS"]); [(print(k, json.load(urllib.request.urlopen(v.rstrip("/")+"/api/state", timeout=5))["world"]["world_id"])) for k,v in p.items()]'
```

Sustituye `ARCHIVO_OVERRIDE.yml` por `compose-local-ssh.yml` en el ordenador y por `compose-gcp-ssh.yml` en la VM; conserva otros archivos y el nombre de proyecto si los usas. Cada clave impresa debe coincidir con el `world_id` recibido. Si falla, revisa el túnel, los puertos, los IDs y la salida de `docker compose logs app`; no publiques los puertos para forzar la conexión.

Abre `http://127.0.0.1:8000` para la aldea local y `http://127.0.0.1:18000` para la de GCP. En el Portal de Mundos, envía un habitante y comprueba su identidad de origen y su regreso. Cierra el túnel con `Ctrl+C`, inicia un viaje de prueba y observa que queda pendiente; al abrirlo de nuevo, debería reintentarse. La [práctica de viajes](https://github.com/mimove/edem2627-aldea/blob/main/docs/02-aldeas-conectadas.md) explica las tablas `travel_presence` y `travel_receipts` y los visitantes atrapados.

## 5. VirtualBox y cierre

Una tercera aldea en VirtualBox necesita una ruta bidireccional propia: la red host-only no conecta automáticamente con la VPC. Este túnel se ha validado para **dos aldeas**, no para tres; deja la ampliación para otra práctica y no añadas destinos sin comprobar la conectividad entre todos los contenedores.

Cierra el túnel con `Ctrl+C` cuando termines. Conserva los volúmenes de PostgreSQL si quieres mantener las partidas. Detén la VM de GCP cuando no la uses y revisa los recursos facturables.
